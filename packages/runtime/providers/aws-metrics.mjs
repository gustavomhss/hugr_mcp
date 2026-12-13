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

const scope = { accountId: z.string().regex(/^\d{12}$/), region: z.string().regex(/^[a-z]{2}-[a-z]+-\d$/) };
const scoped = (a, b) => a.accountId === b.accountId && a.region === b.region;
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

const membership = z.strictObject({
  ...scope, group: alias, selectedAt: timestamp, start: minute, end: minute, complete: z.literal(true),
  members: z.array(z.strictObject({
    name: instanceId, alias,
    intervals: z.array(z.strictObject({ start: minute, end: minute })).min(1).max(6),
  })).max(6),
}).refine(({ start, end, selectedAt, members }) => start < end && end <= selectedAt &&
  distinct(members.map(m => m.alias)) && distinct(members.map(m => m.name)) &&
  members.every(m => m.intervals.every((r, i) => start <= r.start && r.start < r.end && r.end <= end &&
    (!i || r.start >= m.intervals[i - 1].end))));

const health = {
  scope: ({ group, start }, now, data) => start === "latest"
    ? { group, start: data.gridStart, end: data.gridEnd } : { group },
  config: z.union([
    z.strictObject({ ...healthOptions, inventory: membership }),
    z.strictObject({ ...healthOptions, instances: resources(instanceId, 6) }),
    z.strictObject({ ...healthOptions, instanceTag: z.strictObject({
      key: z.string().regex(/^[a-zA-Z0-9_.:/+-]{1,127}$/),
      value: z.string().regex(/^[a-zA-Z0-9_.:/+-]{1,256}$/),
    }).describe("Select up to six instances currently matching this exact tag") }),
  ]),
  async collect({ scopeAlias, group, instances, instanceTag, inventory, checks, start, periods }, io) {
    if (start === "latest") start = (Math.floor(io.now / 60) - periods) * 60;
    const gridEnd = start + periods * 60, readings = [];
    check(start >= Math.max(0, io.now - 14 * 86400) && gridEnd <= io.now);
    if (instanceTag) {
      instances = await taggedInstances(io, instanceTag);
    }
    if (inventory) {
      check(scoped(inventory, io) && inventory.group === group && inventory.selectedAt <= io.now &&
        inventory.start === start && inventory.end === gridEnd &&
        inventory.members.reduce((n, m) => n + m.intervals.length, 0) * checks.length <= 30);
      instances = inventory.members;
    }
    let expected = 0;
    const intervals = [];
    for (const { name, alias: instance, intervals: windows } of instances) {
      const grid = new Map();
      for (const interval of windows ?? [{ start, end: gridEnd }]) {
        intervals.push({ instance, ...interval });
        expected += (interval.end - interval.start) / 60;
        for (const kind of checks) {
          const points = await statistics(io, {
            Namespace: "AWS/EC2", MetricName: "StatusCheckFailed_" + names[kind],
            Dimensions: [{ Name: "InstanceId", Value: name }],
            Period: 60, Statistics: ["Maximum"], Unit: "Count",
          }, interval.start, interval.end);
          for (const [at, value] of points) {
            check(value === 0 || value === 1);
            // EC2 performs these status checks on running instances only.
            const row = grid.get(at) ?? { at, instance, state: "running", system: null, guest: null, storage: null };
            row[kind] = value ? "failed" : "ok";
            grid.set(at, row);
          }
        }
      }
      readings.push(...[...grid.values()].sort((a, b) => a.at - b.at));
    }
    const complete = readings.length === expected &&
      readings.every(row => checks.every(kind => row[kind] !== null));
    return { scopeAlias, group, coverage: complete ? "complete" : "partial", periodSeconds: 60,
      selectedAt: inventory?.selectedAt ?? io.now, ...(inventory && { intervals }),
      gridStart: start, gridEnd, instances: instances.map(r => r.alias), checks, readings };
  },
};

const functionName = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
// Host batches come from one regional collection. Recheck the function set and account
// balance with AWS at both ends before accepting the host's individual reservations.
const batchSettings = { quota: units, unreserved: units, functionCount: z.int().min(0).max(64) };
const reservationBatches = z.strictObject({
  ...scope, capturedAt: timestamp, ...batchSettings,
  batches: z.array(z.strictObject({
    capturedAt: timestamp,
    rows: z.array(z.strictObject({
      name: functionName, reserved: z.union([units, z.literal("unconfigured")]),
    })).min(1).max(26),
  })).max(8),
}).refine(o => o.batches.reduce((n, b) => n + b.rows.length, 0) <= 64);

function verifiedNames(inventory, io, max, requireArn = true) {
  const names = z.array(functionName).max(max).refine(distinct).parse(inventory.map(r => r.FunctionName)).sort();
  for (const row of inventory) {
    if (!requireArn && row.FunctionArn === undefined) continue;
    check(row.FunctionArn === `arn:aws:lambda:${io.region}:${io.accountId}:function:${row.FunctionName}`);
  }
  return names;
}

async function readReservation(io, name) {
  const data = await io.aws("lambda", "get-function-concurrency", { FunctionName: name });
  const reservation = z.strictObject({ ReservedConcurrentExecutions: units.optional() }).parse(data);
  return reservation.ReservedConcurrentExecutions ?? "unconfigured";
}

const lambda = {
  config: z.union([
    z.strictObject({ scopeAlias: alias, functions: resources(functionName, 26) }),
    z.strictObject({
      scopeAlias: alias,
      reservationBatches: reservationBatches.optional(),
      regionalTarget: z.strictObject({ name: functionName, alias: alias.default("target") })
        .describe("Read reservations for all functions in this region and allow proposals only for this target"),
    }),
  ]),
  scope: o => o.regionalTarget ? { functionAlias: o.regionalTarget.alias } : {},
  async collect({ scopeAlias, functions, regionalTarget, reservationBatches: packet }, io) {
    if (packet) check(scoped(packet, io) && packet.capturedAt <= io.now && io.now - packet.capturedAt <= 300);
    const { AccountLimit, AccountUsage } = await io.aws("lambda", "get-account-settings", {});
    const quota = units.parse(AccountLimit.ConcurrentExecutions);
    const unreserved = units.parse(AccountLimit.UnreservedConcurrentExecutions);
    const inventory = await pages(io, "lambda", "list-functions", {}, "Functions", 64, "NextMarker", "Marker");
    const discovered = verifiedNames(inventory, io, regionalTarget && !packet ? 26 : 64, !!regionalTarget);
    if (regionalTarget) {
      // The underscore prefix cannot collide with a user alias. Never send
      // discovered names back to AWS before validating the entire inventory.
      functions = discovered.map((name, i) => ({
        name, alias: name === regionalTarget.name ? regionalTarget.alias : "_peer" + i,
      }));
    }
    const complete = discovered.length === AccountUsage.FunctionCount && discovered.length === functions.length &&
      functions.every(f => discovered.includes(f.name));
    if (packet) {
      const rows = packet.batches.flatMap(b => b.rows);
      const target = regionalTarget.name;
      const current = discovered.includes(target) ? await readReservation(io, target) : undefined;
      const finalNames = verifiedNames(await pages(io, "lambda", "list-functions", {},
        "Functions", 64, "NextMarker", "Marker"), io, 64);
      const final = await io.aws("lambda", "get-account-settings", {});
      const stable = complete && current === rows.find(r => r.name === target)?.reserved &&
        packet.batches.every(b => b.capturedAt === packet.capturedAt) &&
        packet.quota === quota && packet.unreserved === unreserved && packet.functionCount === discovered.length &&
        final.AccountLimit.ConcurrentExecutions === quota && final.AccountLimit.UnreservedConcurrentExecutions === unreserved &&
        final.AccountUsage.FunctionCount === discovered.length && finalNames.length === discovered.length &&
        finalNames.every(n => discovered.includes(n)) && rows.length === discovered.length &&
        distinct(rows.map(r => r.name)) && rows.every(r => discovered.includes(r.name));
      return { scopeAlias, capturedAt: packet.capturedAt, quota, unreserved, coverage: stable ? "complete" : "partial",
        functions: functions.map(({ name, alias: id }) => ({
          id, reserved: stable ? rows.find(r => r.name === name).reserved : null,
        })) };
    }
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
      rows.push({ id, reserved: await readReservation(io, name) });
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

const traffic = z.strictObject({
  ...scope, service: alias, start: timestamp, changeAt: timestamp, end: timestamp,
  rows: z.array(z.strictObject({
    operation: alias, before: units.nullable(), after: units.nullable(), complete: z.boolean(),
  })).max(40),
}).refine(o => distinct(o.rows.map(r => r.operation.toLowerCase())));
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
      ...logOptions, traffic: traffic.optional(), changeAt: timestamp, secondsPerWindow: z.int().min(1).max(43200),
      codes: labels(code).default("aliases"), operations: labels(alias).default("aliases"),
    }).refine(o => o.changeAt >= o.secondsPerWindow && o.changeAt + o.secondsPerWindow <= 253402300799),
  ]),
  async collect({ scopeAlias, service, start, end, changeAt, secondsPerWindow, logGroupName, codes, operations, traffic }, io) {
    if (changeAt !== undefined) {
      start = changeAt - secondsPerWindow;
      end = changeAt + secondsPerWindow;
    }
    check(end <= io.now);
    if (traffic) check(scoped(traffic, io) && traffic.service === service && traffic.start === start &&
      traffic.changeAt === changeAt && traffic.end === end);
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
    const volumes = traffic?.rows.flatMap(({ operation, ...row }) => {
      const name = classifyOperation(operation);
      return name === null ? [] : [{ ...row, operation: name.toLowerCase() }];
    });
    return { scopeAlias, service, start, end, coverage: "complete", gaps: [], events,
      ...(traffic && { traffic: { start, changeAt, end, rows: volumes } }) };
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

const metricUnit = z.enum([
  "Seconds", "Microseconds", "Milliseconds", "Percent", "Count", "None",
  "Bytes", "Kilobytes", "Megabytes", "Gigabytes", "Terabytes",
  "Bits", "Kilobits", "Megabits", "Gigabits", "Terabits",
  "Bytes/Second", "Kilobytes/Second", "Megabytes/Second", "Gigabytes/Second", "Terabytes/Second",
  "Bits/Second", "Kilobits/Second", "Megabits/Second", "Gigabits/Second", "Terabits/Second", "Count/Second",
]);

// Only previous rules for the same metric and alarm incarnation may contribute.
// Keep metric identity and dimensions pinned to the verified AWS alarm.
const revisionHistory = z.strictObject({
  ...scope, alarmName: z.string().min(1).max(255), alarmAlias: alias,
  createdAt: timestamp, currentUpdatedAt: timestamp, complete: z.boolean(),
  revisions: z.array(z.strictObject({
    revision: alias.refine(r => r !== "current"), effectiveFrom: timestamp, effectiveUntil: timestamp,
    Namespace: z.string().min(1).max(255), MetricName: z.string().min(1).max(255),
    Dimensions: z.array(z.strictObject({
      Name: z.string().min(1).max(255), Value: z.string().min(1).max(1024),
    })).max(30).refine(ds => distinct(ds.map(d => d.Name))),
    Unit: metricUnit, Statistic: z.enum(["Average", "Maximum", "Minimum", "Sum", "SampleCount"]),
    Period: z.int().min(60).max(86400).multipleOf(60),
    EvaluationPeriods: z.int().min(1).max(12), DatapointsToAlarm: z.int().min(1).max(12),
    ComparisonOperator: z.enum(Object.keys(comparisons)), Threshold: z.number().min(-1e15).max(1e15),
    TreatMissingData: z.enum(["missing", "ignore", "breaching", "notBreaching"]),
  }).refine(r => r.effectiveFrom < r.effectiveUntil && r.DatapointsToAlarm <= r.EvaluationPeriods)).max(8),
}).refine(h => h.createdAt <= h.currentUpdatedAt &&
  h.revisions.every(r => r.effectiveFrom >= h.createdAt && r.effectiveUntil <= h.currentUpdatedAt));

const alarm = {
  evidenceFields: ["evaluationEnd"],
  scope: ({ alarmAlias, transitionAt }, now, data) => ({
    alarmAlias, transitionAt: transitionAt === "latest" ? data.history[0].at : transitionAt,
  }),
  config: z.strictObject({
    scopeAlias: alias, alarmAlias: alias, alarmName: z.string().regex(/^[A-Za-z0-9 _./-]{1,255}$/),
    revisionHistory: revisionHistory.optional(),
    transitionAt: z.union([timestamp, z.literal("latest")]),
    evaluationEnd: z.union([minute, z.literal("from_history")]).default("from_history"),
  }).refine(o => o.evaluationEnd === "from_history" || (o.transitionAt !== "latest" && o.evaluationEnd <= o.transitionAt)),
  async collect({ scopeAlias, alarmAlias, alarmName, transitionAt, evaluationEnd, revisionHistory: versions }, io) {
    const automatic = evaluationEnd === "from_history";
    const latest = transitionAt === "latest";
    const cutoff = io.now - 14 * 86400;
    if (!latest) check(transitionAt < io.now && (automatic ? transitionAt : evaluationEnd) >= cutoff);
    let [rule] = await pages(io, "cloudwatch", "describe-alarms", {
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
    let updated = epoch(rule.AlarmConfigurationUpdatedTimestamp);
    let revision = "current", effectiveUntil = null;
    if (versions) {
      check(scoped(versions, io) && versions.alarmName === alarmName && versions.alarmAlias === alarmAlias &&
        rule.AlarmArn && versions.currentUpdatedAt === Math.floor(updated) && updated <= io.now &&
        versions.createdAt <= transitionAt);
      if (updated >= transitionAt && history.length === 1) {
        const active = versions.revisions.filter(r => r.effectiveFrom <= transitionAt && transitionAt < r.effectiveUntil);
        const old = active[0];
        if (active.length > 1 || (old && versions.revisions.filter(r => r.revision === old.revision).length !== 1))
          return { ...source, revisionIssue: "configuration_conflict" };
        if (!versions.complete) return { ...source, revisionIssue: "configuration_partial" };
        if (!old) return { ...source, revisionIssue: "configuration_missing" };
        check(!rule.Metrics && old.Namespace === rule.Namespace && old.MetricName === rule.MetricName &&
          Array.isArray(rule.Dimensions) && old.Dimensions.length === rule.Dimensions.length &&
          old.Dimensions.every(d => rule.Dimensions.some(t => d.Name === t.Name && d.Value === t.Value)));
        revision = old.revision;
        updated = old.effectiveFrom;
        effectiveUntil = old.effectiveUntil;
        rule = old;
      }
    }
    if (revision === "current" && updated >= transitionAt)
      return { ...source, revisionIssue: "configuration_partial" };
    if (history.length !== 1 || rule.Metrics || rule.ExtendedStatistic ||
        !rule.Unit || !Object.hasOwn(comparisons, rule.ComparisonOperator) ||
        rule.EvaluationPeriods > 12 || rule.Period % 60 !== 0) return source;
    const periodSeconds = z.int().min(60).max(86400).parse(rule.Period);
    const periods = z.int().min(1).max(12).parse(rule.EvaluationPeriods);
    const window = automatic && evaluatedWindow(reason, rule, updated, transition);
    if (automatic) {
      if (!window) return source;
      evaluationEnd = history[0].evaluationEnd = window.end;
    }
    const unit = metricUnit.parse(rule.Unit);
    const dimensions = z.array(z.object({
      Name: z.string().min(1).max(255), Value: z.string().min(1).max(1024),
    })).max(30).parse(rule.Dimensions);
    check(distinct(dimensions.map(d => d.Name)));
    const points = await statistics(io, {
      Namespace: z.string().min(1).max(255).parse(rule.Namespace),
      MetricName: z.string().min(1).max(255).parse(rule.MetricName),
      Dimensions: dimensions, Unit: unit, Period: periodSeconds,
      Statistics: [z.enum(["Average", "Minimum", "Maximum", "Sum", "SampleCount"]).parse(rule.Statistic)],
    }, evaluationEnd - periods * periodSeconds, evaluationEnd);
    if (window && window.entries.some(([at, value]) => points.has(at) && points.get(at) !== value))
      throw new Error("AWS evaluation and metric aggregates disagree");
    // Use the AWS spelling through point validation. Only local series keys need aliases.
    const series = { seriesAlias: "metric", unit: unit.replace("/Second", "PerSecond"), periodSeconds };
    source.configurations.push({ revision, effectiveFrom: Math.ceil(updated), effectiveUntil,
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
