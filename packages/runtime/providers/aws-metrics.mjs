import { z } from "zod";

const alias = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,23}$/);
const timestamp = z.int().min(0).max(253402300799);
const minute = timestamp.multipleOf(60);
const iso = seconds => new Date(seconds * 1000).toISOString();
const epoch = value => Date.parse(z.iso.datetime({ offset: true }).parse(value)) / 1000;
const units = z.int().min(0).max(1_000_000_000);
const distinct = values => new Set(values).size === values.length;
const resources = (name, max) => z.array(z.strictObject({ alias, name })).min(1).max(max)
  .refine(rows => distinct(rows.map(r => r.alias)) && distinct(rows.map(r => r.name)));

function check(condition) {
  if (!condition) throw new Error("Invalid or incomplete AWS observation");
}

async function pages(io, service, operation, input, key, limit, token, requestKey = token) {
  const rows = [], seen = new Set();
  let args = input;
  for (let page = 0; page < 12; page++) {
    const result = await io.aws(service, operation, args);
    check(Array.isArray(result[key]) && result[key].length + rows.length <= limit);
    rows.push(...result[key]);
    if (result[token] === undefined) return rows;
    const next = z.string().min(1).max(8192).parse(result[token]);
    check(!seen.has(next));
    seen.add(next);
    args = { ...input, [requestKey]: next };
  }
  throw new Error("AWS page budget exceeded");
}

async function statistics(io, metric, start, end) {
  check(start >= io.now - 14 * 86400 && end <= io.now);
  const { Label, Datapoints } = await io.aws("cloudwatch", "get-metric-statistics", {
    ...metric, StartTime: iso(start), EndTime: iso(end),
  });
  check(Label === metric.MetricName && Array.isArray(Datapoints) && Datapoints.length <= 12);
  const points = new Map();
  for (const point of Datapoints) {
    const at = epoch(point.Timestamp);
    check(at >= start && at < end && (at - start) % metric.Period === 0 &&
      !points.has(at) && point.Unit === metric.Unit);
    points.set(at, z.number().min(-1e15).max(1e15).parse(point[metric.Statistics[0]]));
  }
  return points;
}

const names = { system: "System", guest: "Instance", storage: "AttachedEBS" };
const instanceId = z.string().regex(/^i-(?:[0-9a-f]{8}|[0-9a-f]{17})$/);
const healthOptions = {
  scopeAlias: alias, group: alias, periods: z.int().min(1).max(12),
  start: z.union([minute, z.literal("latest").describe("Use the last N closed minute intervals at startup")]),
  checks: z.array(z.enum(Object.keys(names))).min(1).max(3).refine(distinct),
};

async function taggedInstances(io, { key, value }) {
  const reservations = await pages(io, "ec2", "describe-instances", {
    Filters: [{ Name: "tag:" + key, Values: [value] }], MaxResults: 6,
  }, "Reservations", 6, "NextToken");
  const ids = new Set();
  for (const reservation of reservations) {
    const { OwnerId, Instances } = reservation;
    check(OwnerId === io.accountId && Array.isArray(Instances) && Instances.length > 0 &&
      ids.size + Instances.length <= 6);
    for (const { InstanceId, Tags } of Instances) {
      check(instanceId.safeParse(InstanceId).success && !ids.has(InstanceId) && Array.isArray(Tags));
      const matches = Tags.filter(tag => tag.Key === key);
      check(matches.length === 1 && matches[0].Value === value);
      ids.add(InstanceId);
    }
  }
  return [...ids].sort().map((name, i) => ({ name, alias: "node" + (i + 1) }));
}

const health = {
  scope: ({ group, start }, now, data) => start === "latest"
    ? { group, start: data.gridStart, end: data.gridEnd } : { group },
  config: z.union([
    z.strictObject({ ...healthOptions, instances: resources(instanceId, 6) }),
    z.strictObject({ ...healthOptions, instanceTag: z.strictObject({
      key: z.string().regex(/^[a-zA-Z0-9_.:/+-]{1,127}$/),
      value: z.string().regex(/^[a-zA-Z0-9_.:/+-]{1,256}$/),
    }).describe("Select up to six instances currently matching this exact tag") }),
  ]),
  async collect({ scopeAlias, group, instances, instanceTag, checks, start, periods }, io) {
    if (start === "latest") start = (Math.floor(io.now / 60) - periods) * 60;
    const gridEnd = start + periods * 60, readings = [];
    check(start >= Math.max(0, io.now - 14 * 86400) && gridEnd <= io.now);
    if (instanceTag) {
      instances = await taggedInstances(io, instanceTag);
    }
    for (const { name, alias: instance } of instances) {
      const grid = new Map();
      for (const kind of checks) {
        const points = await statistics(io, {
          Namespace: "AWS/EC2", MetricName: "StatusCheckFailed_" + names[kind],
          Dimensions: [{ Name: "InstanceId", Value: name }],
          Period: 60, Statistics: ["Maximum"], Unit: "Count",
        }, start, gridEnd);
        for (const [at, value] of points) {
          check(value === 0 || value === 1);
          // EC2 performs these status checks on running instances only.
          const row = grid.get(at) ?? { at, instance, state: "running", system: null, guest: null, storage: null };
          row[kind] = value ? "failed" : "ok";
          grid.set(at, row);
        }
      }
      readings.push(...[...grid.values()].sort((a, b) => a.at - b.at));
    }
    const complete = readings.length === instances.length * periods &&
      readings.every(row => checks.every(kind => row[kind] !== null));
    return { scopeAlias, group, coverage: complete ? "complete" : "partial", periodSeconds: 60,
      gridStart: start, gridEnd, instances: instances.map(r => r.alias), checks, readings };
  },
};

const functionName = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const lambda = {
  config: z.union([
    z.strictObject({ scopeAlias: alias, functions: resources(functionName, 26) }),
    z.strictObject({
      scopeAlias: alias,
      regionalTarget: z.strictObject({ name: functionName, alias: alias.default("target") })
        .describe("Read reservations for all functions in this region and allow proposals only for this target"),
    }),
  ]),
  scope: o => o.regionalTarget ? { functionAlias: o.regionalTarget.alias } : {},
  async collect({ scopeAlias, functions, regionalTarget }, io) {
    const { AccountLimit, AccountUsage } = await io.aws("lambda", "get-account-settings", {});
    const quota = units.parse(AccountLimit.ConcurrentExecutions);
    const unreserved = units.parse(AccountLimit.UnreservedConcurrentExecutions);
    const inventory = await pages(io, "lambda", "list-functions", {}, "Functions", 64, "NextMarker", "Marker");
    const discovered = inventory.map(r => r.FunctionName);
    check(distinct(discovered) && discovered.every(n => typeof n === "string" && n.length > 0));
    if (regionalTarget) {
      // The underscore prefix cannot collide with a user alias. Never send
      // discovered names back to AWS before validating the entire inventory.
      const names = z.array(functionName).max(26).parse(discovered).sort();
      for (const row of inventory) {
        check(row.FunctionArn === `arn:aws:lambda:${io.region}:${io.accountId}:function:${row.FunctionName}`);
      }
      functions = names.map((name, i) => ({
        name, alias: name === regionalTarget.name ? regionalTarget.alias : "_peer" + i,
      }));
    }
    const complete = discovered.length === AccountUsage.FunctionCount && discovered.length === functions.length &&
      functions.every(f => discovered.includes(f.name));
    const rows = [];
    const missingTarget = regionalTarget && !discovered.includes(regionalTarget.name);
    for (const { alias: id, name } of functions) {
      if (!discovered.includes(name)) continue;
      // A missing target already makes the proposal undecidable. Keep the
      // verified inventory but skip reading unrelated reservation amounts.
      if (missingTarget) {
        rows.push({ id, reserved: null });
        continue;
      }
      const data = await io.aws("lambda", "get-function-concurrency", { FunctionName: name });
      const { ReservedConcurrentExecutions } = z.strictObject({ ReservedConcurrentExecutions: units.optional() }).parse(data);
      rows.push({ id, reserved: ReservedConcurrentExecutions ?? "unconfigured" });
    }
    return { scopeAlias, capturedAt: io.now, coverage: complete ? "complete" : "partial",
      quota, unreserved, functions: rows };
  },
};

const code = z.string().regex(/^[A-Za-z0-9_-]{1,16}$/);
const labels = schema => z.union([
  z.array(schema).min(1).max(40).refine(distinct),
  z.literal("aliases").describe("Group valid observed labels by snapshot-local aliases only"),
]);

function classifier(selection, schema, prefix, normalize) {
  if (selection !== "aliases") return value => selection.includes(value) ? value : null;
  const ids = new Map();
  return value => {
    if (!schema.safeParse(value).success) return null;
    const key = normalize(value);
    if (!ids.has(key)) ids.set(key, prefix + (ids.size + 1));
    return ids.get(key);
  };
}

const logOptions = {
  scopeAlias: alias, service: alias,
  logGroupName: z.string().regex(/^[.\-_/#A-Za-z0-9]{1,512}$/),
};
const logs = {
  scope: ({ service, changeAt }) => changeAt === undefined ? { service } : { service, changeAt },
  config: z.union([
    z.strictObject({
      ...logOptions, start: timestamp, end: timestamp, codes: labels(code), operations: labels(alias),
    }).refine(o => o.end > o.start && o.end - o.start <= 86400),
    z.strictObject({
      ...logOptions, changeAt: timestamp, secondsPerWindow: z.int().min(1).max(43200),
      codes: labels(code).default("aliases"), operations: labels(alias).default("aliases"),
    }).refine(o => o.changeAt >= o.secondsPerWindow && o.changeAt + o.secondsPerWindow <= 253402300799),
  ]),
  async collect({ scopeAlias, service, start, end, changeAt, secondsPerWindow, logGroupName, codes, operations }, io) {
    if (changeAt !== undefined) {
      start = changeAt - secondsPerWindow;
      end = changeAt + secondsPerWindow;
    }
    check(end <= io.now);
    const rows = await pages(io, "logs", "filter-log-events", {
      logGroupName, startTime: start * 1000, endTime: end * 1000 - 1,
      filterPattern: '{ $.level = "ERROR" }', unmask: false, limit: 41,
    }, "events", 40, "nextToken");
    const ids = new Set();
    const classifyCode = classifier(codes, code, "code", value => value);
    const classifyOperation = classifier(operations, alias, "op", value => value.toLowerCase());
    const events = rows.map(({ eventId, timestamp, message }, index) => {
      check(typeof eventId === "string" && eventId.length && !ids.has(eventId) &&
        Number.isSafeInteger(timestamp) && timestamp >= start * 1000 && timestamp < end * 1000);
      ids.add(eventId);
      let record;
      try { record = JSON.parse(message); } catch { throw new Error("Malformed AWS log event"); }
      check(record?.level === "ERROR");
      return { id: "event" + (index + 1), at: Math.floor(timestamp / 1000), orderAlias: null,
        code: classifyCode(record.code),
        operation: classifyOperation(record.operation) };
    });
    return { scopeAlias, service, start, end, coverage: "complete", gaps: [], events };
  },
};

const comparisons = { GreaterThanThreshold: "gt", GreaterThanOrEqualToThreshold: "gte",
  LessThanThreshold: "lt", LessThanOrEqualToThreshold: "lte" };
const state = z.enum(["OK", "ALARM", "INSUFFICIENT_DATA"]);

// A reason can list only the triggering subset. Require every evaluated period
// explicitly, with the same statistic, threshold and period as the active rule.
function evaluatedWindow(reason, rule, updated, transition) {
  if (!reason || reason.version !== "1.0" || reason.period !== rule.Period ||
      reason.statistic !== rule.Statistic || reason.threshold !== rule.Threshold ||
      !Array.isArray(reason.evaluatedDatapoints) || reason.evaluatedDatapoints.length !== rule.EvaluationPeriods ||
      !Array.isArray(reason.recentDatapoints) || reason.recentDatapoints.length !== rule.EvaluationPeriods)
    return null;
  const time = value => epoch(z.string().parse(value).replace(/\+0000$/, "Z"));
  const start = time(reason.startDate);
  const query = time(reason.queryDate);
  const end = start + rule.Period * rule.EvaluationPeriods;
  if (start % 60 !== 0 || updated > query || end > query || query > transition) return null;
  const entries = reason.evaluatedDatapoints.map(p => [time(p.timestamp), z.number().parse(p.value)]);
  entries.sort(([a], [b]) => a - b);
  if (!entries.every(([at, value], index) =>
    at === start + index * rule.Period && value === reason.recentDatapoints[index])) return null;
  return { end, entries };
}

const alarm = {
  evidenceFields: ["evaluationEnd"],
  scope: ({ alarmAlias, transitionAt }, now, data) => ({
    alarmAlias, transitionAt: transitionAt === "latest" ? data.history[0].at : transitionAt,
  }),
  config: z.strictObject({
    scopeAlias: alias, alarmAlias: alias, alarmName: z.string().regex(/^[A-Za-z0-9 _./-]{1,255}$/),
    transitionAt: z.union([timestamp, z.literal("latest")]),
    evaluationEnd: z.union([minute, z.literal("from_history")]).default("from_history"),
  }).refine(o => o.evaluationEnd === "from_history" || (o.transitionAt !== "latest" && o.evaluationEnd <= o.transitionAt)),
  async collect({ scopeAlias, alarmAlias, alarmName, transitionAt, evaluationEnd }, io) {
    const automatic = evaluationEnd === "from_history";
    const latest = transitionAt === "latest";
    const cutoff = io.now - 14 * 86400;
    if (!latest) check(transitionAt < io.now && (automatic ? transitionAt : evaluationEnd) >= cutoff);
    const [rule] = await pages(io, "cloudwatch", "describe-alarms", {
      AlarmNames: [alarmName], AlarmTypes: ["MetricAlarm"],
    }, "MetricAlarms", 1, "NextToken");
    check(rule?.AlarmName === alarmName);
    if (rule.AlarmArn !== undefined)
      check(rule.AlarmArn === `arn:aws:cloudwatch:${io.region}:${io.accountId}:alarm:${alarmName}`);
    if (latest) {
      transitionAt = Math.floor(epoch(rule.StateTransitionedTimestamp));
      check(transitionAt >= Math.max(1, cutoff) && transitionAt < io.now);
    }
    const items = await pages(io, "cloudwatch", "describe-alarm-history", {
      AlarmName: alarmName, AlarmTypes: ["MetricAlarm"], HistoryItemType: "StateUpdate",
      StartDate: iso(transitionAt - 1), EndDate: iso(transitionAt + 1),
    }, "AlarmHistoryItems", 12, "NextToken");
    const history = [];
    let reason, transition;
    for (const item of items) {
      check(item.AlarmName === alarmName && item.HistoryItemType === "StateUpdate" &&
        (item.AlarmType === undefined || item.AlarmType === "MetricAlarm"));
      const instant = epoch(item.Timestamp);
      const at = Math.floor(instant);
      if (at !== transitionAt) continue;
      let data;
      try { data = JSON.parse(item.HistoryData); } catch { throw new Error("Malformed alarm history"); }
      const from = state.parse(data.oldState.stateValue), to = state.parse(data.newState.stateValue);
      check(from !== to);
      history.push({ at, from, to, evaluationEnd: automatic ? null : evaluationEnd });
      reason = data.newState.stateReasonData;
      transition = instant;
    }
    if (latest) check(history.length === 1 && history[0].to === rule.StateValue);
    const source = { scopeAlias, alarmAlias, historyCoverage: "complete", history,
      configurationCoverage: "partial", configurations: [], pointCoverage: "partial", points: [] };
    const updated = epoch(rule.AlarmConfigurationUpdatedTimestamp);
    if (history.length !== 1 || updated >= transitionAt || rule.Metrics || rule.ExtendedStatistic ||
        !rule.Unit || !Object.hasOwn(comparisons, rule.ComparisonOperator) ||
        rule.EvaluationPeriods > 12 || rule.Period % 60 !== 0) return source;
    const periodSeconds = z.int().min(60).max(86400).parse(rule.Period);
    const periods = z.int().min(1).max(12).parse(rule.EvaluationPeriods);
    const window = automatic && evaluatedWindow(reason, rule, updated, transition);
    if (automatic) {
      if (!window) return source;
      evaluationEnd = history[0].evaluationEnd = window.end;
    }
    const series = { seriesAlias: "metric", unit: alias.parse(rule.Unit), periodSeconds };
    const dimensions = z.array(z.object({
      Name: z.string().min(1).max(255), Value: z.string().min(1).max(1024),
    })).max(30).parse(rule.Dimensions);
    check(distinct(dimensions.map(d => d.Name)));
    const points = await statistics(io, {
      Namespace: z.string().min(1).max(255).parse(rule.Namespace),
      MetricName: z.string().min(1).max(255).parse(rule.MetricName),
      Dimensions: dimensions, Unit: series.unit, Period: periodSeconds,
      Statistics: [z.enum(["Average", "Minimum", "Maximum", "Sum", "SampleCount"]).parse(rule.Statistic)],
    }, evaluationEnd - periods * periodSeconds, evaluationEnd);
    if (window && window.entries.some(([at, value]) => points.has(at) && points.get(at) !== value))
      throw new Error("AWS evaluation and metric aggregates disagree");
    source.configurations.push({ revision: "current", effectiveFrom: Math.ceil(updated), effectiveUntil: null,
      ...series, periods, required: rule.DatapointsToAlarm ?? periods, threshold: rule.Threshold,
      comparison: comparisons[rule.ComparisonOperator], missingPolicy: rule.TreatMissingData === "breaching"
        ? "breach" : rule.TreatMissingData === "notBreaching" ? "within" : null });
    source.configurationCoverage = "complete";
    for (const [at, value] of points) source.points.push({ ...series, end: at + periodSeconds, value });
    source.points.sort((a, b) => a.end - b.end);
    if (points.size === periods) source.pointCoverage = "complete";
    return source;
  },
};

export const collectors = {
  "aws-cloudwatch/alarm_triage": alarm,
  "aws-cloudwatch/log_error_investigation": logs,
  "aws-ec2/instance_health_triage": health,
  "aws-lambda/concurrency_capacity_planner": lambda,
};
