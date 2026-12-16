import { z } from "zod";

const obj = z.strictObject;
const alias = z.string().regex(/^[a-zA-Z][a-zA-Z0-9_-]{0,31}$/);
const stamp = z.int().min(0).max(253402300799);
const minute = stamp.multipleOf(60);
const count = z.int().min(0).max(1e12);
const distinct = (rows) => new Set(rows).size === rows.length;
const scope = { accountId: z.string().regex(/^\d{12}$/), region: z.string().regex(/^[a-z]{2}-[a-z]+-\d$/) };
const scoped = (a, b) => a.accountId === b.accountId && a.region === b.region;
const iso = (at) => new Date(at * 1000).toISOString();
const epoch = (time) => Date.parse(z.iso.datetime({ offset: true }).parse(time)) / 1000;
function check(ok) {
  if (!ok) throw new Error("Missing, inconsistent or out-of-scope AWS evidence");
}

async function pages(io, service, operation, args, consume, stopAfterPage) {
  const key = service === "logs" ? "nextToken" : "NextToken";
  const seen = new Set();
  let request = args;
  for (let page = 1; page <= 8; page++) {
    const response = await io.aws(service, operation, request);
    consume(response, page);
    if (response[key] === undefined) return page;
    const token = z.string().min(1).max(8192).parse(response[key]);
    check(!seen.has(token));
    if (stopAfterPage?.(page)) return page;
    seen.add(token);
    request = { ...args, [key]: token };
  }
  throw new Error("AWS pagination limit");
}

const levels = ["debug", "info", "warn", "error", "fatal"];
const severity = z.enum(levels);
const summaryBudget = obj({ maxPages: z.int().min(1).max(8), maxUnique: z.int().min(1).max(256) });
// Events tied at one instant cannot demonstrate a later recurrence. Test the
// same stream omission across groups, even when their individual weak points differ.
function recurrenceSpread(byGroup) {
  const simultaneousOnly = [], later = [], crossStream = [], survivesAnyOneStreamLoss = [];
  const lost = new Map();
  for (const [group, rows] of byGroup) {
    if (rows.length < 2) continue;
    if (rows.every(r => r.at === rows[0].at)) {
      simultaneousOnly.push(group);
      continue;
    }
    later.push(group);
    const streams = new Set(rows.map(r => r.stream));
    if (streams.size > 1) crossStream.push(group);
    let robust = true;
    for (const stream of streams) {
      const retained = rows.filter(r => r.stream !== stream);
      if (retained.some(r => r.at !== retained[0].at)) continue;
      robust = false;
      lost.set(stream, (lost.get(stream) ?? 0) + 1);
    }
    if (robust) survivesAnyOneStreamLoss.push(group);
  }
  return { simultaneousOnly, later, crossStream, survivesAnyOneStreamLoss,
    minimumLaterAfterOneStreamLoss: later.length - Math.max(0, ...lost.values()) };
}
const repeatedGroups = z.array(count).max(128);
const logs = {
  name: "aws_cloudwatch_select_recurring_errors",
  kind: "direct",
  description:
    "Which filtered events meet the severity threshold and repeat by structured code and operation? No raw messages.",
  config: obj({
    logGroupName: z.string().regex(/^[\w./#-]{1,512}$/),
    filterPattern: z
      .string()
      .min(1)
      .max(1024)
      .refine((s) => Boolean(s.trim())),
    start: stamp,
    end: stamp,
    minimum: severity,
    summary: summaryBudget.optional(),
  }),
  answer: obj({
    start: stamp,
    end: stamp,
    minimum: severity,
    pages: count,
    duplicates: count,
    selected: count,
    pending: count,
    recurrenceSpread: obj({
      simultaneousOnly: repeatedGroups, later: repeatedGroups, crossStream: repeatedGroups,
      survivesAnyOneStreamLoss: repeatedGroups, minimumLaterAfterOneStreamLoss: count,
    }).optional(),
    summary: obj({
      budget: summaryBudget,
      coverage: z.enum(["complete", "partial"]),
      counts: z.enum(["exact", "lower_bounds"]),
      unique: count,
      groups: z.array(obj({ group: count, occurrences: count })).max(256),
    }).optional(),
    events: z.array(
      obj({
        event: count,
        timestampMs: z.int(),
        pages: z.array(count),
        severity: severity.nullable(),
        status: z.enum(["selected", "below_minimum", "missing_severity", "missing_signature"]),
        group: count.nullable(),
        occurrences: count.nullable(),
      }),
    ),
  }),
  async collect({ logGroupName, filterPattern, start, end, minimum, summary }, io) {
    check(start < end && end <= io.now && end - start <= 86400);
    const byGroup = new Map(), events = new Map(),
      groups = new Map();
    let duplicates = 0, truncated = false;
    const total = await pages(
      io,
      "logs",
      "filter-log-events",
      {
        logGroupName,
        filterPattern,
        startTime: start * 1000,
        endTime: end * 1000 - 1,
        limit: 64,
      },
      (page, n) => {
        check(Array.isArray(page.events) && page.events.length <= 64);
        for (const { eventId, logStreamName, timestamp, message } of page.events) {
          check(
            typeof eventId === "string" &&
              eventId &&
              typeof logStreamName === "string" &&
              logStreamName &&
              Number.isSafeInteger(timestamp) &&
              timestamp >= start * 1000 &&
              timestamp < end * 1000 &&
              typeof message === "string",
          );
          const key = JSON.stringify([logStreamName, eventId]),
            prior = events.get(key);
          if (prior) {
            check(prior.timestampMs === timestamp && prior.message === message);
            duplicates++;
            if (!prior.pages.includes(n)) prior.pages.push(n);
            continue;
          }
          if (summary && events.size >= summary.maxUnique) {
            truncated = true;
            continue;
          }
          check(events.size < (summary?.maxUnique ?? 64));
          let body;
          try {
            body = JSON.parse(message);
          } catch {
            body = null;
          }
          const level = body?.severity ?? body?.level;
          const normalized = typeof level === "string" ? level.trim().toLowerCase() : "";
          const value = levels.includes(normalized) ? normalized : null;
          const signature = [body?.code, body?.operation];
          const status = !value
            ? "missing_severity"
            : levels.indexOf(value) < levels.indexOf(minimum)
              ? "below_minimum"
              : signature.every((s) => typeof s === "string" && s.trim())
                ? "selected"
                : "missing_signature";
          let group = null;
          if (status === "selected") {
            const pair = JSON.stringify(signature.map((s) => s.trim()));
            if (!groups.has(pair)) groups.set(pair, groups.size + 1);
            group = groups.get(pair);
            if (!byGroup.has(group)) byGroup.set(group, []);
            byGroup.get(group).push({ at: timestamp, stream: logStreamName });
          }
          events.set(key, {
            event: events.size + 1,
            message,
            timestampMs: timestamp,
            pages: [n],
            severity: value,
            status,
            group,
          });
        }
      },
      (page) => {
        if (summary && page >= summary.maxPages) truncated = true;
        return truncated;
      },
    );
    const rows = [...events.values()];
    const occurrences = (group) => rows.filter((r) => r.group === group).length;
    return {
      start,
      end,
      minimum,
      pages: total,
      recurrenceSpread: recurrenceSpread(byGroup),
      ...(summary && { summary: {
        budget: summary, coverage: truncated ? "partial" : "complete",
        counts: truncated ? "lower_bounds" : "exact", unique: rows.length,
        groups: [...groups.values()].map((group) => ({ group, occurrences: occurrences(group) })),
      } }),
      duplicates,
      selected: rows.filter((r) => r.group).length,
      pending: rows.filter((r) => r.status.startsWith("missing")).length,
      events: summary ? [] : rows.map(({ message, ...r }) => ({
        ...r,
        occurrences: r.group ? occurrences(r.group) : null,
      })),
    };
  },
};

const label = z.string().regex(/^[A-Za-z0-9_./:$+=-]{1,128}$/);
const dimensions = z
  .array(obj({ Name: label, Value: label }))
  .max(16)
  .refine((ds) => distinct(ds.map((d) => d.Name)));
const metric = obj({ Namespace: label, MetricName: label, Dimensions: dimensions });
const windowFields = {
  metric,
  start: minute,
  period: z.int().min(60).max(3600).multipleOf(60),
  periods: z.int().min(1).max(48),
};
function grid({ start, period, periods }, io) {
  check(start % period === 0 && start >= io.now - 14 * 86400 && start + periods * period <= io.now);
  return Array.from({ length: periods }, (_, i) => start + i * period);
}
const comparisonStart = z.union([minute, z.literal("latest_closed")]);
function resolveWindow(o, now) {
  if (o.start !== "latest_closed") return o;
  return { ...o, start: minute.parse((Math.floor(now / o.period) - o.periods) * o.period) };
}

const percent = z.number().min(0).max(100);
// Compare exact basis points before division so equality never becomes a breach.
const basisPoints = percent.multipleOf(0.01);
const ramp = obj({
  firstAt: minute,
  expiresAt: minute,
  initialB: basisPoints,
  finalB: basisPoints,
  stepPoints: basisPoints.positive(),
  everySeconds: z
    .int()
    .min(60)
    .max(14 * 86400)
    .multipleOf(60),
}).refine((r) => r.firstAt < r.expiresAt);

function rolloutTargets(schedule, times, period) {
  if (Array.isArray(schedule)) {
    check(schedule.every(({ at }, i) => times.includes(at) && (!i || at > schedule[i - 1].at)));
    return times.map((at) => schedule.findLast((row) => row.at <= at)?.targetB ?? null);
  }
  const { firstAt, expiresAt, initialB, finalB, stepPoints, everySeconds } = schedule;
  check([firstAt, expiresAt, everySeconds].every((t) => t % period === 0));
  const initial = Math.round(initialB * 100);
  const change = Math.round(finalB * 100) - initial;
  return times.map((at) => {
    if (at < firstAt || at >= expiresAt) return null;
    const moved = Math.floor((at - firstAt) / everySeconds) * Math.round(stepPoints * 100);
    return (initial + Math.sign(change) * Math.min(Math.abs(change), moved)) / 100;
  });
}

function exceeds(a, b, target, tolerance) {
  const total = BigInt(a + b);
  const diff = BigInt(b) * 10000n - total * BigInt(Math.round(target * 100));
  return (diff < 0n ? -diff : diff) > total * BigInt(Math.round(tolerance * 100));
}
// Keep the traffic volume of each period fixed. Opposite deviations in two
// periods cannot cancel. A fractional band may contain no feasible integer.
function trafficExposure(periods, tolerancePoints, reconcileTotal) {
  const tolerance = Math.round(tolerancePoints * 100);
  const result = {
    basis: reconcileTotal ? "reconciled" : "pair",
    excludedPeriods: 0, infeasibleAt: [], comparableTraffic: 0, moveToB: 0, moveFromB: 0,
    largestMove: 0, largestAt: [],
  };
  for (const row of periods) {
    const status = row.reconciliation?.globalStatus ?? row.status;
    if (status !== "within" && status !== "outside") {
      result.excludedPeriods++;
      continue;
    }
    const target = Math.round(row.targetB * 100);
    const total = BigInt(row.a + row.b);
    const lower = Number((total * BigInt(Math.max(0, target - tolerance)) + 9999n) / 10000n);
    const upper = Number(total * BigInt(Math.min(10000, target + tolerance)) / 10000n);
    if (lower > upper) {
      result.infeasibleAt.push(row.at);
      continue;
    }
    result.comparableTraffic += Number(total);
    const delta = Math.max(lower, Math.min(upper, row.b)) - row.b;
    if (!delta) continue;
    result.moveToB += Math.max(0, delta);
    result.moveFromB += Math.max(0, -delta);
    if (Math.abs(delta) > result.largestMove) {
      result.largestMove = Math.abs(delta);
      result.largestAt = [];
    }
    if (Math.abs(delta) === result.largestMove) result.largestAt.push(row.at);
  }
  return result;
}
const volume = z.int().nonnegative();
const rollout = {
  name: "aws_cloudwatch_rollout_share",
  kind: "hybrid",
  description: "When did version B's share of paired Count sums deviate from the supplied rollout schedule?",
  evidenceFields: ["schedule"],
  config: obj({
    ...windowFields,
    start: comparisonStart,
    versionDimension: label,
    reconcileTotal: z.literal(true).optional(),
    a: label,
    b: label,
    tolerancePoints: basisPoints,
    schedule: z.union([
      z
        .array(obj({ at: minute, targetB: basisPoints }))
        .min(1)
        .max(48),
      ramp,
    ]),
  }),
  answer: obj({
    tolerancePoints: basisPoints,
    pages: count,
    deviations: count,
    exposure: obj({
      basis: z.enum(["pair", "reconciled"]), excludedPeriods: count,
      infeasibleAt: z.array(stamp).max(48), comparableTraffic: volume, moveToB: volume,
      moveFromB: volume, largestMove: volume, largestAt: z.array(stamp).max(48),
    }).optional(),
    periods: z.array(
      obj({
        at: stamp,
        a: count.nullable(),
        b: count.nullable(),
        targetB: percent.nullable(),
        shareB: percent.nullable(),
        reconciliation: obj({
          total: count.nullable(),
          unaccounted: z.int().min(-2e12).max(1e12).nullable(),
          globalStatus: z.enum(["within", "outside", "inconclusive", "no_target", "no_traffic"]),
        }).optional(),
        deltaPoints: z.number().nullable(),
        status: z.enum(["missing_pair", "no_traffic", "no_target", "outside", "within"]),
      }),
    ),
  }),
  async collect(o, io) {
    o = resolveWindow(o, io.now);
    const times = grid(o, io),
      { metric, versionDimension, period, schedule, tolerancePoints } = o;
    check(o.a !== o.b && !metric.Dimensions.some((d) => d.Name === versionDimension));
    const targets = rolloutTargets(schedule, times, period);
    const ids = o.reconcileTotal ? ["a", "b", "total"] : ["a", "b"];
    const values = Object.fromEntries(ids.map((id) => [id, new Map()]));
    const pageCount = await pages(
      io,
      "cloudwatch",
      "get-metric-data",
      {
        StartTime: iso(o.start),
        EndTime: iso(o.start + o.periods * period),
        ScanBy: "TimestampAscending",
        MetricDataQueries: ids.map((Id) => ({
          Id,
          MetricStat: {
            Metric: Id === "total" ? metric : {
              ...metric,
              Dimensions: [...metric.Dimensions, { Name: versionDimension, Value: o[Id] }],
            },
            Stat: "Sum",
            Unit: "Count",
            Period: period,
          },
        })),
      },
      (page) => {
        check(
          Array.isArray(page.MetricDataResults) &&
            page.MetricDataResults.length === ids.length &&
            distinct(page.MetricDataResults.map((r) => r.Id)) &&
            (page.Messages === undefined || (Array.isArray(page.Messages) && !page.Messages.length)),
        );
        for (const { Id, StatusCode, Timestamps, Values, Messages } of page.MetricDataResults) {
          check(
            ids.includes(Id) &&
              (StatusCode === "Complete" || (StatusCode === "PartialData" && page.NextToken)) &&
              (Messages === undefined || (Array.isArray(Messages) && !Messages.length)) &&
              Array.isArray(Timestamps) &&
              Array.isArray(Values) &&
              Timestamps.length === Values.length &&
              Values.length <= times.length,
          );
          Timestamps.forEach((time, i) => {
            const at = epoch(time);
            check(times.includes(at) && !values[Id].has(at));
            values[Id].set(at, count.parse(Values[i]));
          });
        }
      },
    );
    const periods = times.map((at, i) => {
      const a = values.a.get(at) ?? null,
        b = values.b.get(at) ?? null,
        targetB = targets[i];
      const missing = a === null || b === null;
      const shareB = missing || a + b === 0 ? null : (100 * b) / (a + b);
      const deltaPoints = shareB === null || targetB === null ? null : shareB - targetB;
      const status = missing
        ? "missing_pair"
        : shareB === null
          ? "no_traffic"
          : targetB === null
            ? "no_target"
            : exceeds(a, b, targetB, tolerancePoints)
              ? "outside"
              : "within";
      const pair = { at, a, b, targetB, shareB, deltaPoints, status };
      if (!o.reconcileTotal) return pair;
      const total = values.total.get(at) ?? null;
      const unaccounted = missing || total === null ? null : total - a - b;
      return { ...pair, reconciliation: {
        total, unaccounted, globalStatus: unaccounted === 0 ? status : "inconclusive",
      } };
    });
    return {
      pages: pageCount,
      tolerancePoints,
      periods,
      exposure: trafficExposure(periods, tolerancePoints, o.reconcileTotal),
      deviations: periods.filter((r) => r.status === "outside").length,
    };
  },
};

async function stats(o, io, Statistics) {
  const times = grid(o, io);
  const { Label, Datapoints } = await io.aws("cloudwatch", "get-metric-statistics", {
    ...o.metric,
    Unit: o.unit,
    Statistics,
    Period: o.period,
    StartTime: iso(o.start),
    EndTime: iso(o.start + o.periods * o.period),
  });
  check(Label === o.metric.MetricName && Array.isArray(Datapoints) && Datapoints.length <= times.length);
  return Datapoints;
}
const sameMetric = (a, b) =>
  a.MetricName === b.MetricName &&
  a.Namespace === b.Namespace &&
  a.Dimensions.length === b.Dimensions.length &&
  a.Dimensions.every((d) => b.Dimensions.some((t) => t.Name === d.Name && t.Value === d.Value));
const exported = obj({
  ...scope,
  metric,
  period: z.int().positive(),
  at: stamp,
  unit: label,
  average: z.number(),
  samples: count,
});
const usedPeriod = obj({ row: count, at: stamp, samples: count, average: z.number() });
function latencyPeaks(used, period, limitMs) {
  let worst = null;
  const runs = [];
  for (const point of [...used].sort((a, b) => a.at - b.at)) {
    if (!worst || point.average > worst.average) worst = point;
    if (point.average <= limitMs) continue;
    const previous = runs.at(-1);
    if (previous?.end === point.at) previous.end += period;
    else runs.push({ start: point.at, end: point.at + period });
  }
  return { limitMs, worst, runs };
}
// Represent finite, nonnegative JSON decimals in a common unit. Even a
// subnormal value has no digits below 10^-324 in its shortest decimal spelling.
export function latencyUnits(ms) {
  const [coefficient, exponent = "0"] = String(ms).split("e");
  const [whole, fraction = ""] = coefficient.split(".");
  return BigInt(whole + fraction) * 10n ** BigInt(324 + Number(exponent) - fraction.length);
}

function meanSensitivity(times, candidates, limitMs) {
  const periods = times.map(at => candidates.filter(r => r.at === at).map(r => ({
    row: r.row, weight: BigInt(r.samples), sum: latencyUnits(r.average) * BigInt(r.samples),
  }))).filter(rows => rows.length);
  const duplicatePeriods = periods.filter(rows => rows.length > 1).length;
  const unique = periods.filter(rows => rows.length === 1).flat();
  const totals = rows => ({
    weight: rows.reduce((n, r) => n + r.weight, 0n),
    sum: rows.reduce((n, r) => n + r.sum, 0n),
  });
  const report = ({ sum, weight }) => ({
    // Retain guard digits through the division, rounding only for display.
    ms: Number(String(sum * 10n ** 20n / weight) + "e-344"), samples: Number(weight),
    ...(limitMs !== undefined && { aboveLimit: sum > latencyUnits(limitMs) * weight }),
  });
  const compare = (a, b) => a.sum * b.weight - b.sum * a.weight;

  function omitOne(direction) {
    const all = totals(unique);
    const alternatives = unique.map(r => ({
      row: r.row, weight: all.weight - r.weight, sum: all.sum - r.sum,
    }));
    const best = alternatives.reduce((a, b) => direction * compare(a, b) >= 0n ? a : b);
    return { ...report(best), omittedRows: alternatives.filter(a => compare(a, best) === 0n).map(a => a.row) };
  }
  function chooseOne(direction) {
    // At a trial mean, each period independently maximizes (or minimizes)
    // its weighted residual. A zero total residual certifies the optimum.
    // Each strict step moves the mean monotonically across a piecewise linear
    // envelope with at most one segment per candidate in each period.
    let trial = totals(periods.map(rows => rows[0]));
    for (let i = 0; i <= candidates.length; i++) {
      const chosen = periods.map(rows => rows.reduce((a, b) =>
        direction * (compare(a, trial) - compare(b, trial)) >= 0n ? a : b));
      const next = totals(chosen);
      if (compare(next, trial) === 0n) return { ...report(next), rows: chosen.map(r => r.row) };
      trial = next;
    }
    throw Error("Unresolved latency bounds");
  }
  return {
    duplicatePeriods, absentPeriods: times.length - periods.length,
    omitOne: unique.length < 2 ? null : { low: omitOne(-1n), high: omitOne(1n) },
    chooseOne: !duplicatePeriods ? null : { low: chooseOne(-1n), high: chooseOne(1n) },
  };
}
const meanBound = { ms: z.number().nonnegative(), samples: z.int().positive(), aboveLimit: z.boolean().optional() };
const omitBound = obj({ ...meanBound, omittedRows: z.array(count).min(1).max(48) });
const choiceBound = obj({ ...meanBound, rows: z.array(count).min(1).max(48) });
const latency = {
  name: "aws_cloudwatch_window_latency",
  kind: "direct",
  kindFor: (o) => (o.source === "export" ? "local" : "direct"),
  description:
    "What is the sample-weighted mean in milliseconds and which periods lack usable observations? Choose AWS or supplied rows.",
  evidenceFields: ["rows"],
  config: obj({
    ...windowFields,
    source: z.enum(["aws", "export"]),
    limitMs: z.number().nonnegative().optional(),
    rows: z.array(exported).max(96).optional(),
  }).refine((o) => (o.source === "export" ? !!o.rows : !o.rows)),
  answer: obj({
    source: z.enum(["aws", "export"]),
    weightedMs: z.number().nullable(),
    meanSensitivity: obj({
      duplicatePeriods: count, absentPeriods: count,
      omitOne: obj({ low: omitBound, high: omitBound }).nullable(),
      chooseOne: obj({ low: choiceBound, high: choiceBound }).nullable(),
    }).optional(),
    samples: z.int(),
    missingSeconds: count,
    missing: z.array(stamp),
    used: z.array(usedPeriod),
    peaks: obj({
      limitMs: z.number().nonnegative(),
      worst: usedPeriod.nullable(),
      runs: z.array(obj({ start: stamp, end: stamp })).max(24),
    }).optional(),
    rejected: z.array(
      obj({
        row: count,
        reason: z.enum(["scope", "metric", "period", "unit", "time", "sample", "duplicate"]),
      }),
    ),
  }),
  async collect(o, io) {
    check((o.source === "export") === (o.rows !== undefined));
    const times = grid(o, io);
    const rows =
      o.rows ??
      (await stats({ ...o, unit: "Milliseconds" }, io, ["SampleCount", "Average"])).map((p) =>
        exported.parse({
          accountId: io.accountId,
          region: io.region,
          metric: o.metric,
          period: o.period,
          at: epoch(p.Timestamp),
          unit: p.Unit,
          average: p.Average,
          samples: p.SampleCount,
        }),
      );
    const candidates = [],
      rejected = [],
      used = [];
    rows.forEach((r, i) => {
      const reason = !scoped(r, io)
        ? "scope"
        : !sameMetric(r.metric, o.metric)
          ? "metric"
          : r.period !== o.period
            ? "period"
            : r.unit !== "Milliseconds"
              ? "unit"
              : !times.includes(r.at)
                ? "time"
                : !r.samples || r.average < 0
                  ? "sample"
                  : null;
      if (reason) rejected.push({ row: i + 1, reason });
      else candidates.push({ row: i + 1, at: r.at, samples: r.samples, average: r.average });
    });
    for (const r of candidates) {
      if (candidates.some((t) => t.at === r.at && t.row !== r.row))
        rejected.push({ row: r.row, reason: "duplicate" });
      else used.push(r);
    }
    const missing = times.filter((at) => !used.some((r) => r.at === at)),
      samples = used.reduce((s, r) => s + r.samples, 0);
    return {
      source: o.source,
      meanSensitivity: meanSensitivity(times, candidates, o.limitMs),
      weightedMs: samples ? used.reduce((s, r) => s + r.average * r.samples, 0) / samples : null,
      samples,
      missing,
      missingSeconds: missing.length * o.period,
      ...(o.limitMs !== undefined && { peaks: latencyPeaks(used, o.period, o.limitMs) }),
      used,
      rejected,
    };
  },
};

const band = obj({ start: stamp, observed: count, min: z.number().nullable(), max: z.number().nullable() });
function range(start, series) {
  const values = series.filter((v) => v !== null),
    complete = values.length === series.length;
  return {
    start,
    observed: values.length,
    min: complete ? Math.min(...values) : null,
    max: complete ? Math.max(...values) : null,
  };
}
async function averages(o, io) {
  const points = new Map(),
    times = grid(o, io);
  for (const p of await stats(o, io, ["Average"])) {
    const at = epoch(p.Timestamp);
    check(p.Unit === o.unit && times.includes(at) && !points.has(at));
    points.set(at, z.number().parse(p.Average));
  }
  return times.map((at) => points.get(at) ?? null);
}
const outside = (v, b) => (v === null || b.min === null ? null : v < b.min || v > b.max);
const serviceCalendar = obj({
  utcWeekdays: z.array(z.int().min(1).max(7)).min(1).max(7).refine(distinct),
  excludeDates: z.array(z.iso.date()).max(366).refine(distinct),
  windows: z.int().min(2).max(6),
});
function calendarStarts(o, now, span) {
  if (Array.isArray(o.equivalentStarts)) return o.equivalentStarts;
  const { utcWeekdays, excludeDates, windows } = o.equivalentStarts;
  const eligible = (at) =>
    utcWeekdays.includes(new Date(at * 1000).getUTCDay() || 7) &&
    !excludeDates.includes(iso(at).slice(0, 10));
  const starts = [];
  // A window lasts at most one day. Check both dates if it spans midnight.
  check(86400 % o.period === 0);
  for (let days = 1; days <= 14 && starts.length < windows; days++) {
    const at = o.start - days * 86400;
    if (at < 0 || at < now - 14 * 86400) break;
    if (at + span <= o.start - span && eligible(at) && eligible(at + span - 1)) starts.unshift(at);
  }
  check(starts.length === windows);
  return starts;
}
function referencePosition(value, observations) {
  if (value === null || observations.includes(null)) return null;
  const ordered = [...observations].sort((a, b) => a - b);
  const middle = Math.floor(ordered.length / 2);
  return {
    median: ordered.length % 2 ? ordered[middle] : ordered[middle - 1] / 2 + ordered[middle] / 2,
    below: ordered.filter((v) => v < value).length,
    above: ordered.filter((v) => v > value).length,
  };
}
const position = obj({ median: z.number(), below: count, above: count }).nullable();
const direction = z.enum(["above", "below"]);
function jointRuns(points, previous, period) {
  const runs = [];
  for (const point of points) {
    if (!point.outsidePrevious || !point.outsideCalendar) continue;
    const vsPrevious = point.value > previous.max ? "above" : "below";
    const vsCalendar = point.value > point.equivalent.max ? "above" : "below";
    const last = runs.at(-1);
    if (last?.end === point.at && last.vsPrevious === vsPrevious && last.vsCalendar === vsCalendar)
      last.end += period;
    else runs.push({ start: point.at, end: point.at + period, vsPrevious, vsCalendar });
  }
  return runs;
}
const anomaly = {
  name: "aws_cloudwatch_compare_reference_bands",
  kind: "hybrid",
  description:
    "Which period averages fell outside the preceding range or the same slot on the selected operational calendar?",
  evidenceFields: ["equivalentStarts"],
  config: obj({
    ...windowFields,
    start: comparisonStart,
    unit: z.enum(["Count", "Milliseconds", "Percent", "Seconds", "Bytes"]),
    periods: z.int().min(2).max(24),
    equivalentStarts: z.union([z.array(minute).min(2).max(6).refine(distinct), serviceCalendar]),
  }),
  answer: obj({
    previous: band,
    jointRuns: z.array(obj({
      start: stamp, end: stamp, vsPrevious: direction, vsCalendar: direction,
    })).max(24).optional().describe("Contiguous periods outside both ranges, split on gaps or changes of direction. End exclusive."),
    equivalentStarts: z.array(stamp),
    points: z.array(
      obj({
        at: stamp,
        value: z.number().nullable(),
        outsidePrevious: z.boolean().nullable(),
        outsideCalendar: z.boolean().nullable(),
        equivalent: band,
        calendarPosition: position,
        previousPosition: position,
        disagree: z.boolean().nullable(),
      }),
    ),
  }),
  async collect(o, io) {
    o = resolveWindow(o, io.now);
    const times = grid(o, io),
      span = o.period * o.periods,
      prior = o.start - span;
    const equivalentStarts = calendarStarts(o, io.now, span);
    check(
      equivalentStarts.every((at, i) => at + span <= prior && (!i || at >= equivalentStarts[i - 1] + span)),
    );
    for (const start of [prior, ...equivalentStarts]) grid({ ...o, start }, io);
    const recent = await averages(o, io),
      preceding = await averages({ ...o, start: prior }, io),
      previous = range(prior, preceding),
      calendar = [];
    for (const start of equivalentStarts) calendar.push(await averages({ ...o, start }, io));
    const points = times.map((at, i) => {
      const value = recent[i],
        equivalent = range(
          equivalentStarts[0] + i * o.period,
          calendar.map((c) => c[i]),
        );
      const a = outside(value, previous),
        b = outside(value, equivalent);
      return {
        at,
        value,
        equivalent,
        calendarPosition: referencePosition(value, calendar.map((c) => c[i])),
        previousPosition: referencePosition(value, preceding),
        outsidePrevious: a,
        outsideCalendar: b,
        disagree: a === null || b === null ? null : a !== b,
      };
    });
    return { previous, equivalentStarts, points, jointRuns: jointRuns(points, previous, o.period) };
  },
};

const eni = z.string().regex(/^eni-(?:[a-f0-9]{8}|[a-f0-9]{17})$/);
const allocation = z.string().regex(/^eipalloc-(?:[a-f0-9]{8}|[a-f0-9]{17})$/);
const sg = z.string().regex(/^sg-(?:[a-f0-9]{8}|[a-f0-9]{17})$/);
const plan = { ...scope, revision: alias, effectiveAt: stamp, expiresAt: stamp };
function active(p, io) {
  check(scoped(p, io) && p.effectiveAt <= io.now && p.expiresAt > io.now);
}
const relation = z.enum(["same", "distinct"]);
const field = z.enum(["SubnetId", "VpcId", "AvailabilityZone"]);
const port = z.int().min(0).max(65535);
const protocol = z.enum(["tcp", "udp"]);
const ipv4 = z.ipv4(),
  cidr = z.cidrv4();
const limits = obj({ complete: z.boolean(), cidr, from: port, to: port }).refine((l) => l.from <= l.to);
const client = { id: alias, ip: ipv4, limits: limits.optional() };
const approvedCases = z
  .array(obj({ ...client, protocol, port }))
  .min(1)
  .max(8)
  .refine((rows) => distinct(rows.map((r) => r.id)));

// Resolve all three checks against a single approved deployment revision.
// Current EC2 observations never supply missing targets, rules or clients.
const deployment = obj({
  ...plan,
  nodes: z
    .array(
      obj({
        name: alias,
        interface: eni,
        allocations: z.array(z.union([allocation, obj({ allocation, expectedPrivateIp: ipv4 })])).max(24).optional(),
      }),
    )
    .min(1)
    .max(24),
  constraints: z
    .array(
      obj({
        rule: alias,
        field,
        relation,
        nodes: z.array(alias).min(2).max(6).refine(distinct),
      }),
    )
    .min(1)
    .max(4)
    .optional(),
  services: z
    .array(
      obj({
        node: alias,
        protocol,
        port,
        clients: z
          .array(obj(client))
          .min(1)
          .max(8),
      }),
    )
    .min(1)
    .max(8)
    .optional(),
}).refine(({ nodes, constraints = [], services = [] }) => {
  const names = nodes.map((n) => n.name);
  const allocations = nodes.flatMap((n) => n.allocations ?? []).map((a) => a.allocation ?? a);
  return (
    distinct(names) &&
    distinct(nodes.map((n) => n.interface)) &&
    allocations.length <= 24 &&
    distinct(allocations) &&
    distinct(constraints.map((r) => r.rule)) &&
    constraints.every((r) => r.nodes.every((name) => names.includes(name))) &&
    services.every((s) => names.includes(s.node))
  );
});
function serviceCases(manifest, id, io) {
  if (Array.isArray(manifest)) return manifest;
  active(manifest, io);
  const node = manifest.nodes.find((n) => n.interface === id);
  check(node);
  return approvedCases.parse(
    manifest.services
      .filter((s) => s.node === node.name)
      .flatMap(({ protocol, port, clients }) => clients.map((c) => ({ ...c, protocol, port }))),
  );
}
// A source allocation can explain only one planned slot, even with multiple
// candidate rows. A slot may require a private address as well as the interface.
function targetCoverage(targets, rows) {
  const candidates = targets.map(t => rows.filter(r => r.AllocationId === t.allocation));
  function fits(r, target, allowUnknown) {
    if (r.NetworkInterfaceId === undefined ? !allowUnknown : r.NetworkInterfaceId !== target.expected)
      return false;
    if (!target.expectedPrivateIp) return true;
    return ipv4.safeParse(r.PrivateIpAddress).success
      ? r.PrivateIpAddress === target.expectedPrivateIp : allowUnknown;
  }
  function maximum(allowDuplicates, allowUnknown) {
    const sources = new Map();
    function assign(slot, seen) {
      return candidates.some((observed, source) => {
        if (seen.has(source) || (!allowDuplicates && observed.length > 1)) return false;
        if (!observed.length ? !allowUnknown : !observed.some(r => fits(r, targets[slot], allowUnknown)))
          return false;
        seen.add(source);
        if (sources.has(source) && !assign(sources.get(source), seen)) return false;
        sources.set(source, slot);
        return true;
      });
    }
    for (const slot of targets.keys()) assign(slot, new Set());
    return sources.size;
  }
  const sameAllocation = candidates.filter((rs, i) => rs.some(r => fits(r, targets[i], false))).length;
  const uniqueOnly = maximum(false, false);
  const choosingDuplicates = maximum(true, false);
  const includingUnknowns = maximum(true, true);
  return { sameAllocation, uniqueOnly, choosingDuplicates, includingUnknowns,
    minimumUnaccounted: targets.length - includingUnknowns };
}
const bindings = {
  name: "aws_ec2_migration_bindings",
  kind: "hybrid",
  description: "Which Elastic IP allocations differ from the interface targets in a current migration plan?",
  evidenceFields: ["plan"],
  config: obj({
    plan: z.union([
      obj({
        ...plan,
        targets: z
          .array(obj({ allocation, expected: eni, expectedPrivateIp: ipv4.optional() }))
          .min(1)
          .max(24)
          .refine((rows) => distinct(rows.map((r) => r.allocation))),
      }),
      deployment.refine((p) => p.nodes.some((n) => n.allocations?.length)),
    ]),
  }),
  answer: obj({
    revision: alias,
    observedAt: stamp,
    targetCoverage: obj({
      sameAllocation: count, uniqueOnly: count, choosingDuplicates: count,
      includingUnknowns: count, minimumUnaccounted: count,
    }).optional(),
    bindings: z.array(
      obj({
        allocation,
        expected: eni,
        expectedPrivateIp: ipv4.optional(),
        actualPrivateIp: ipv4.nullable().optional(),
        interfaceMatches: z.boolean().nullable().optional(),
        addressMatches: z.boolean().nullable().optional(),
        actual: eni.nullable(),
        rows: count,
        status: z.enum(["ambiguous", "missing", "unconfirmed", "consistent", "different"]),
      }),
    ),
  }),
  async collect({ plan }, io) {
    active(plan, io);
    const targets =
      plan.targets ??
      plan.nodes.flatMap((n) =>
        (n.allocations ?? []).map((a) => ({
          ...(typeof a === "string" ? { allocation: a } : a),
          expected: n.interface,
        })),
      );
    const ids = targets.map((t) => t.allocation);
    const response = await io.aws("ec2", "describe-addresses", {
      Filters: [{ Name: "allocation-id", Values: ids }],
    });
    const rows = response.Addresses;
    check(response.NextToken === undefined && Array.isArray(rows) && rows.length <= 48);
    for (const r of rows)
      check(
        ids.includes(r.AllocationId) &&
          (r.NetworkInterfaceId === undefined || eni.safeParse(r.NetworkInterfaceId).success),
      );
    return {
      revision: plan.revision,
      observedAt: io.now,
      targetCoverage: targetCoverage(targets, rows),
      bindings: targets.map((t) => {
        const found = rows.filter((r) => r.AllocationId === t.allocation);
        const actual = found.length === 1 ? (found[0].NetworkInterfaceId ?? null) : null;
        const required = t.expectedPrivateIp !== undefined;
        const ip = found.length === 1 ? found[0].PrivateIpAddress : undefined;
        const actualPrivateIp = required && ip !== undefined ? ipv4.parse(ip) : null;
        const interfaceMatches = actual === null ? null : actual === t.expected;
        const addressMatches = actualPrivateIp === null ? null : actualPrivateIp === t.expectedPrivateIp;
        return {
          ...t,
          actual,
          ...(required && { actualPrivateIp, interfaceMatches, addressMatches }),
          rows: found.length,
          status: !found.length
            ? "missing"
            : found.length > 1
              ? "ambiguous"
              : interfaceMatches === false || addressMatches === false
                ? "different"
                : interfaceMatches === null || (required && addressMatches === null)
                  ? "unconfirmed"
                  : "consistent",
        };
      }),
    };
  },
};
async function inventory(io, operation, key, filter, ids) {
  const rows = [];
  await pages(io, "ec2", operation, { Filters: [{ Name: filter, Values: ids }], MaxResults: 50 }, (page) => {
    check(Array.isArray(page[key]) && rows.length + page[key].length <= 64);
    rows.push(...page[key]);
  });
  return rows;
}
async function interfaces(io, ids) {
  const rows = await inventory(
    io,
    "describe-network-interfaces",
    "NetworkInterfaces",
    "network-interface-id",
    ids,
  );
  for (const r of rows) check(ids.includes(r.NetworkInterfaceId) && r.OwnerId === io.accountId);
  return rows;
}
const fieldType = {
  SubnetId: z.string().regex(/^subnet-(?:[0-9a-f]{8}|[0-9a-f]{17})$/),
  VpcId: z.string().regex(/^vpc-(?:[0-9a-f]{8}|[0-9a-f]{17})$/),
  AvailabilityZone: z.string().regex(/^[a-z]{2}-[a-z]+-[1-9][a-z0-9-]{1,30}$/),
};
// Test the plan independently of the observations. Equivalence is transitive
// within each field only. There are at most four rules, hence 15 nonempty subsets.
function planConflicts(rules) {
  const masks = Array.from({ length: (1 << rules.length) - 1 }, (_, i) => i + 1);
  const subset = mask => rules.filter((_, i) => mask & (1 << i));
  const names = mask => subset(mask).map(r => r.rule);
  const conflicts = [];
  for (const mask of masks) {
    if (conflicts.some(smaller => (smaller & mask) === smaller)) continue;
    const selected = subset(mask);
    const parent = new Map();
    const root = key => parent.has(key) ? root(parent.get(key)) : key;
    for (const rule of selected) {
      if (rule.relation !== "same") continue;
      const ids = rule.interfaces.map(id => rule.field + "/" + id);
      const first = root(ids[0]);
      for (const id of ids.slice(1)) if (root(id) !== first) parent.set(root(id), first);
    }
    if (selected.some(r => r.relation === "distinct" &&
      !distinct(r.interfaces.map(id => root(r.field + "/" + id))))) conflicts.push(mask);
  }
  const covers = masks.filter(mask => conflicts.every(core => mask & core));
  const minimum = conflicts.length ? Math.min(...covers.map(mask => subset(mask).length)) : 0;
  return {
    minimalConflicts: conflicts.map(names), minimumRulesToReconcile: minimum,
    minimumSets: covers.filter(mask => subset(mask).length === minimum).map(names),
  };
}
const ruleSets = z.array(z.array(alias).min(1).max(4)).max(6);
const network = {
  name: "aws_ec2_deployment_constraints",
  kind: "hybrid",
  description:
    "Which pairwise deployment constraints disagree with current interface metadata? Missing or duplicate observations remain unresolved.",
  evidenceFields: ["plan"],
  config: obj({
    plan: z.union([
      obj({
        ...plan,
        rules: z
          .array(
            obj({ rule: alias, field, relation, interfaces: z.array(eni).min(2).max(6).refine(distinct) }),
          )
          .min(1)
          .max(4)
          .refine((rs) => distinct(rs.map((r) => r.rule))),
      }),
      deployment.refine((p) => !!p.constraints),
    ]),
  }),
  answer: obj({
    revision: alias,
    planConflicts: obj({
      minimalConflicts: ruleSets, minimumRulesToReconcile: count, minimumSets: ruleSets,
    }).optional(),
    divergent: count,
    inconclusive: count,
    pending: z.array(obj({
      interface: eni, field, reason: z.enum(["absent", "duplicate", "missing", "invalid"]),
      pairs: z.array(count).max(60),
    })).max(24),
    pairs: z.array(
      obj({
        rule: alias,
        field,
        relation,
        left: eni,
        right: eni,
        leftRows: count,
        rightRows: count,
        equal: z.boolean().nullable(),
        status: z.enum(["divergent", "consistent", "inconclusive"]),
      }),
    ),
  }),
  async collect({ plan }, io) {
    active(plan, io);
    const rules =
      plan.rules ??
      plan.constraints.map(({ nodes, ...rule }) => ({
        ...rule,
        interfaces: nodes.map((name) => plan.nodes.find((n) => n.name === name).interface),
      }));
    const rows = await interfaces(io, [...new Set(rules.flatMap((r) => r.interfaces))]);
    const pairs = [], pending = new Map();
    for (const { rule, field, relation, interfaces: ids } of rules) {
      for (const [i, left] of ids.entries())
        for (const right of ids.slice(i + 1)) {
          const [a, b] = [left, right].map((id) => rows.filter((r) => r.NetworkInterfaceId === id));
          let known = true;
          for (const [id, matches] of [[left, a], [right, b]]) {
            const reason = !matches.length ? "absent" : matches.length > 1 ? "duplicate"
              : matches[0][field] == null ? "missing"
              : !fieldType[field].safeParse(matches[0][field]).success ? "invalid" : null;
            if (!reason) continue;
            known = false;
            const key = id + "/" + field;
            if (!pending.has(key)) pending.set(key, { interface: id, field, reason, pairs: [] });
            pending.get(key).pairs.push(pairs.length + 1);
          }
          const equal = known ? a[0][field] === b[0][field] : null;
          const status = !known
            ? "inconclusive"
            : equal === (relation === "same")
              ? "consistent"
              : "divergent";
          pairs.push({
            rule,
            field,
            relation,
            left,
            right,
            leftRows: a.length,
            rightRows: b.length,
            equal,
            status,
          });
        }
    }
    return {
      revision: plan.revision,
      pairs,
      planConflicts: planConflicts(rules),
      pending: [...pending.values()],
      divergent: pairs.filter((r) => r.status === "divergent").length,
      inconclusive: pairs.filter((r) => r.status === "inconclusive").length,
    };
  },
};

const numberOf = (ip) => ip.split(".").reduce((n, x) => n * 256 + Number(x), 0);
function contains(range, ip) {
  const [base, prefix] = range.split("/"),
    width = 2 ** (32 - Number(prefix));
  return Math.floor(numberOf(base) / width) === Math.floor(numberOf(ip) / width);
}
const groupRows = z
  .array(
    obj({
      group: sg,
      complete: z.boolean(),
      rules: z
        .array(
          obj({
            protocol: z.enum(["tcp", "udp", "all"]),
            from: port,
            to: port,
            cidrs: z.array(cidr).min(1).max(64),
          }).refine((r) => r.from <= r.to && (r.protocol !== "all" || (r.from === 0 && r.to === 65535))),
        )
        .max(64),
    }),
  )
  .max(16);
const attached = z.array(sg).min(1).max(8).refine(distinct);
const packet = obj({ ...scope, interface: eni, attached, groups: groupRows });
async function readPacket(io, id) {
  const rows = await interfaces(io, [id]);
  check(rows.length === 1 && Array.isArray(rows[0].Groups));
  const ids = attached.parse(rows[0].Groups.map((g) => g.GroupId));
  const groups = await inventory(io, "describe-security-groups", "SecurityGroups", "group-id", ids);
  const permissionOrdinals = new Map();
  return {
    attached: ids,
    permissionOrdinals,
    groups: groupRows.parse(
      groups.map((g) => {
        check(
          ids.includes(g.GroupId) &&
            g.OwnerId === io.accountId &&
            Array.isArray(g.IpPermissions) &&
            g.IpPermissions.length <= 64,
        );
        let complete = true;
        const rules = [];
        const ordinals = [];
        permissionOrdinals.set(g.GroupId, ordinals);
        for (const [i, p] of g.IpPermissions.entries()) {
          const all = p.IpProtocol === "-1";
          if (!all && !protocol.safeParse(p.IpProtocol).success) {
            complete = false;
            continue;
          }
          if (
            !Array.isArray(p.IpRanges) ||
            !p.IpRanges.length ||
            [p.PrefixListIds, p.UserIdGroupPairs].some((list) => !Array.isArray(list) || list.length)
          )
            complete = false;
          if (Array.isArray(p.IpRanges) && p.IpRanges.length) {
            ordinals.push(i + 1);
            rules.push({
              protocol: all ? "all" : p.IpProtocol,
              from: all ? 0 : p.FromPort,
              to: all ? 65535 : p.ToPort,
              cidrs: p.IpRanges.map((r) => r.CidrIp),
            });
          }
        }
        return { group: g.GroupId, complete, rules };
      }),
    ),
  };
}
function exceedsApproval(rule, approval) {
  const prefix = Number(approval.cidr.split("/")[1]);
  return rule.protocol === "all" || rule.from < approval.from || rule.to > approval.to ||
    rule.cidrs.some((range) => {
      const [base, bits] = range.split("/");
      return Number(bits) < prefix || !contains(approval.cidr, base);
    });
}
// Count administrative references to the same source record across case files.
// A missing comparison cannot establish agreement. Known disagreements persist.
function reviewWorkload(cases) {
  const records = new Map();
  let references = 0;
  for (const { matches } of cases) {
    for (const { group, rules, excess } of matches) {
      for (const ordinal of rules) {
        const key = group + "/" + ordinal;
        const labels = records.get(key) ?? [];
        labels.push(excess?.includes(ordinal));
        records.set(key, labels);
        references++;
      }
    }
  }
  let single = 0, agree = 0, mixed = 0, incomplete = 0;
  for (const labels of records.values()) {
    if (labels.length === 1) single++;
    else if (labels.includes(true) && labels.includes(false)) mixed++;
    else if (labels.includes(undefined)) incomplete++;
    else agree++;
  }
  return { references, distinctRecords: records.size, repeatReferences: references - records.size,
    single, agree, mixed, incomplete };
}
const ingress = {
  name: "aws_ec2_review_ingress_cases",
  kind: "hybrid",
  kindFor: (o) => (o.source === "packet" ? "local" : "hybrid"),
  description:
    "Which attached groups document an IPv4 rule matching an approved case? No traffic, effective-access inference or remediation.",
  evidenceFields: ["packet", "cases"],
  config: obj({
    source: z.enum(["aws", "packet"]),
    interface: eni,
    packet: packet.optional(),
    cases: z.union([approvedCases, deployment.refine((p) => !!p.services)]),
  }).refine((o) => (o.source === "packet" ? !!o.packet : !o.packet)),
  answer: obj({
    source: z.enum(["aws", "packet"]),
    interface: eni,
    unresolved: z.array(sg),
    discarded: count,
    reviewWorkload: obj({
      references: count, distinctRecords: count, repeatReferences: count, single: count,
      agree: count, mixed: count, incomplete: count,
    }).optional(),
    cases: z.array(
      obj({
        id: alias,
        status: z.enum(["documented", "inconclusive", "no_match"]),
        matches: z.array(obj({
          group: sg, rules: z.array(count), excess: z.array(count).nullable().optional(),
        })),
      }),
    ),
  }),
  async collect(o, io) {
    check((o.source === "packet") === (o.packet !== undefined));
    if (o.packet) check(scoped(o.packet, io) && o.packet.interface === o.interface);
    const cases = serviceCases(o.cases, o.interface, io);
    for (const c of cases) if (c.limits)
      check(contains(c.limits.cidr, c.ip) && c.limits.from <= c.port && c.port <= c.limits.to);
    const { attached, groups, permissionOrdinals } = o.packet ?? (await readPacket(io, o.interface));
    const unresolved = [],
      usable = [];
    for (const id of attached) {
      const rows = groups.filter((g) => g.group === id);
      if (rows.length !== 1 || !rows[0].complete) unresolved.push(id);
      if (rows.length === 1) usable.push(rows[0]);
    }
    const answer = {
      source: o.source,
      interface: o.interface,
      unresolved,
      discarded: groups.filter((g) => !attached.includes(g.group)).length,
      cases: cases.map((c) => {
        const matches = [];
        for (const g of usable) {
          const rules = [], excess = c.limits?.complete ? [] : null;
          for (const [i, r] of g.rules.entries()) {
            if ((r.protocol !== "all" && r.protocol !== c.protocol) || c.port < r.from || c.port > r.to ||
              !r.cidrs.some((block) => contains(block, c.ip))) continue;
            const ordinal = permissionOrdinals?.get(g.group)[i] ?? i + 1;
            rules.push(ordinal);
            if (excess && exceedsApproval(r, c.limits)) excess.push(ordinal);
          }
          if (rules.length) matches.push({ group: g.group, rules, ...(c.limits && { excess }) });
        }
        return {
          id: c.id,
          matches,
          status: matches.length ? "documented" : unresolved.length ? "inconclusive" : "no_match",
        };
      }),
    };
    // Preserve near-limit case files. Reserve 300 bytes for the fixed observation
    // envelope. The runtime still validates the full report against its hard cap.
    const enriched = { ...answer, reviewWorkload: reviewWorkload(answer.cases) };
    return Buffer.byteLength(JSON.stringify(enriched)) <= 19700 ? enriched : answer;
  },
};

const version = z.string().regex(/^v[1-9][0-9]{0,7}$/);
const action = z.string().regex(/^[a-zA-Z0-9-]{1,48}:[a-zA-Z0-9]{1,100}$/);
const effect = z.enum(["Allow", "Deny"]);
const actionPattern = z.string().regex(/^(?:\*|[a-zA-Z0-9-]{1,48}:[a-zA-Z0-9*?]{1,100})$/);
// Linear-space glob matching without compiling provider text into regular expressions.
function matches(pattern, action) {
  let i = 0,
    j = 0,
    star = -1,
    mark = 0;
  const p = pattern.toLowerCase(),
    s = action.toLowerCase();
  while (i < s.length) {
    if (p[j] === "?" || p[j] === s[i]) {
      i++;
      j++;
    } else if (p[j] === "*") {
      star = j++;
      mark = i;
    } else if (star !== -1) {
      j = star + 1;
      i = ++mark;
    } else return false;
  }
  return /^\**$/.test(p.slice(j));
}
async function clauses(io, PolicyArn, VersionId) {
  const { PolicyVersion: v } = await io.aws("iam", "get-policy-version", { PolicyArn, VersionId });
  check(v.VersionId === VersionId);
  let doc = v.Document;
  if (typeof doc === "string") doc = JSON.parse(doc.trim().startsWith("{") ? doc : decodeURIComponent(doc));
  const statements = Array.isArray(doc.Statement) ? doc.Statement : [doc.Statement];
  check(statements.length > 0 && statements.length <= 32);
  const skipped = [],
    supported = [],
    conditions = [];
  statements.forEach((s, i) => {
    check(s && typeof s === "object" && !Array.isArray(s));
    const patterns = Array.isArray(s.Action) ? s.Action : [s.Action];
    if (
      !effect.safeParse(s.Effect).success ||
      "NotAction" in s ||
      !patterns.length ||
      patterns.length > 64 ||
      !patterns.every((p) => actionPattern.safeParse(p).success)
    ) {
      skipped.push(i + 1);
      return;
    }
    if ("Condition" in s || "NotResource" in s || "Principal" in s || "NotPrincipal" in s)
      conditions.push(i + 1);
    supported.push({ index: i + 1, effect: s.Effect, patterns });
  });
  return { skipped, conditions, supported };
}
const review = obj({ version, skipped: z.array(count), ignoredContext: z.array(count) });
const actionCatalog = z
  .array(action)
  .min(1)
  .max(24)
  .refine((rows) => distinct(rows.map((a) => a.toLowerCase())));
function versionLiterals(a, b) {
  const literals = new Map();
  for (const version of [a, b]) {
    for (const { patterns } of version.supported) {
      for (const pattern of patterns) {
        if (!action.safeParse(pattern).success) continue;
        if (!literals.has(pattern.toLowerCase())) literals.set(pattern.toLowerCase(), pattern);
      }
    }
  }
  return literals.size ? actionCatalog.parse([...literals.values()]) : [];
}

// Count all distinct wildcard changes, with bounded examples even for large policies.
function wildcardChanges(before, after) {
  return ["Allow", "Deny"].map((effect) => {
    const [left, right] = [before, after].map(({ supported }) => {
      const patterns = new Map();
      for (const row of supported) {
        if (row.effect !== effect) continue;
        for (const pattern of row.patterns) {
          const key = pattern.toLowerCase();
          if (/[?*]/.test(pattern) && !patterns.has(key)) patterns.set(key, pattern);
        }
      }
      return patterns;
    });
    function difference(a, b) {
      const keys = [...a.keys()].filter((k) => !b.has(k)).sort();
      return { count: keys.length, examples: keys.slice(0, 4).map((k) => a.get(k)) };
    }
    return { effect, added: difference(right, left), removed: difference(left, right) };
  });
}
// Keep one copy per occurrence, so repeated text and regrouping remain
// distinguishable. No wildcard expansion or condition comparison here.
function clauseReview(before, after) {
  const groups = new Map(), terms = new Map();
  for (const [side, version] of [before, after].entries()) {
    for (const { index, effect, patterns } of version.supported) {
      const normalized = patterns.map((p) => p.toLowerCase()).sort();
      const key = JSON.stringify([effect, normalized]);
      if (!groups.has(key)) groups.set(key, [[], []]);
      groups.get(key)[side].push(index);
      for (const pattern of normalized) {
        const term = effect + "/" + pattern;
        if (!terms.has(term)) terms.set(term, [0, 0]);
        terms.get(term)[side]++;
      }
    }
  }
  const unmatchedBefore = [], unmatchedAfter = [];
  for (const [left, right] of groups.values()) {
    // Pair identical projections first, in source order for interchangeable copies.
    unmatchedBefore.push(...left.slice(right.length));
    unmatchedAfter.push(...right.slice(left.length));
  }
  const minimumEdits = Math.max(unmatchedBefore.length, unmatchedAfter.length);
  let addedTerms = 0, removedTerms = 0, extraCopies = 0, fewerCopies = 0;
  for (const [left, right] of terms.values()) {
    if (!left) addedTerms++;
    if (!right) removedTerms++;
    const copies = Math.max(0, right - 1) - Math.max(0, left - 1);
    if (copies > 0) extraCopies += copies;
    else fewerCopies -= copies;
  }
  const difference = !groups.size ? "no_supported_rows" : !minimumEdits ? "same" :
    addedTerms || removedTerms ? "terms" : extraCopies || fewerCopies ? "copies" : "regrouped";
  return {
    difference, minimumEdits, unmatchedBefore: unmatchedBefore.sort((a,b) => a-b),
    unmatchedAfter: unmatchedAfter.sort((a,b) => a-b), addedTerms, removedTerms, extraCopies, fewerCopies,
  };
}
const clausePositions = z.array(z.int().min(1).max(32)).max(32);
const termCount = count.max(32 * 64);
const patternDifference = obj({ count, examples: z.array(actionPattern).max(4) });
const policies = {
  name: "aws_iam_compare_action_clauses",
  kind: "hybrid",
  kinds: ["hybrid", "direct"],
  kindFor: (o) => o.reviewVersionLiterals ? "direct" : "hybrid",
  description:
    "How did Action matches change by effect between two managed policy versions? Resources and conditions are not evaluated.",
  evidenceFields: ["catalog"],
  config: obj({
    policyArn: z.string().regex(/^arn:aws:iam::\d{12}:policy\/[\w+=,.@/-]{1,256}$/),
    before: version,
    after: version,
    catalog: actionCatalog.optional(),
    reviewVersionLiterals: z.literal(true).optional(),
  }).refine((o) => (o.catalog !== undefined) !== (o.reviewVersionLiterals === true)),
  answer: obj({
    before: review,
    after: review,
    concreteActions: count.optional(),
    clauseReview: obj({
      difference: z.enum(["no_supported_rows", "same", "terms", "copies", "regrouped"]),
      minimumEdits: count.max(32), unmatchedBefore: clausePositions, unmatchedAfter: clausePositions,
      addedTerms: termCount, removedTerms: termCount, extraCopies: termCount, fewerCopies: termCount,
    }).optional(),
    catalogRequired: z.boolean().optional(),
    patternChanges: z.array(obj({ effect, added: patternDifference, removed: patternDifference })).length(2).optional(),
    matches: z.array(
      obj({
        action,
        effect,
        before: z.array(count),
        after: z.array(count),
        change: z.enum(["added", "preserved", "removed", "none"]),
      }),
    ),
  }),
  async collect({ policyArn, before, after, catalog, reviewVersionLiterals }, io) {
    check(policyArn.split(":")[4] === io.accountId && before !== after);
    const a = await clauses(io, policyArn, before),
      b = await clauses(io, policyArn, after);
    const summary = (version, v) => ({ version, skipped: v.skipped, ignoredContext: v.conditions });
    const rows = [];
    const actions = reviewVersionLiterals ? versionLiterals(a, b) : catalog;
    check(actions.length || a.supported.length || b.supported.length);
    for (const action of actions)
      for (const effect of ["Allow", "Deny"]) {
        const [left, right] = [a, b].map((v) =>
          v.supported
            .filter((s) => s.effect === effect && s.patterns.some((p) => matches(p, action)))
            .map((s) => s.index),
        );
        rows.push({
          action,
          effect,
          before: left,
          after: right,
          change: left.length ? (right.length ? "preserved" : "removed") : right.length ? "added" : "none",
        });
      }
    return {
      before: summary(before, a), after: summary(after, b), matches: rows,
      concreteActions: actions.length, catalogRequired: !actions.length,
      patternChanges: wildcardChanges(a, b),
      clauseReview: clauseReview(a, b),
    };
  },
};

export const collectors = {
  "aws-cloudwatch/filter_log_events": logs,
  "aws-cloudwatch/get_metric_data": rollout,
  "aws-cloudwatch/get_metric_statistics": latency,
  "aws-cloudwatch/metric_anomaly_check": anomaly,
  "aws-ec2/elastic_ip_inventory": bindings,
  "aws-ec2/network_interface_diagnosis": network,
  "aws-ec2/security_group_audit": ingress,
  "aws-iam/policy_overprivilege_scan": policies,
};
