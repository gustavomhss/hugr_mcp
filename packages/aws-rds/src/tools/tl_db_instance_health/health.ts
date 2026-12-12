// The host pins both readers to the same account and region. CloudWatch doesn't echo dimensions.
import { createHash } from "node:crypto";
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";

const GiB = 2 ** 30, minute = 60_000, maxMinutes = 15;
const utc = z.iso.datetime({ precision: 3 });
const aligned = utc.refine(value => value.endsWith(":00.000Z"));
export const request = z.strictObject({ minutes: z.int().min(1).max(maxMinutes) });
export const policy = z.strictObject({
  instanceArn: z.string().max(128).regex(/^arn:aws:rds:[a-z]{2}-[a-z]+-[0-9]:[0-9]{12}:db:(?!.*--)[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/),
  asOf: aligned.refine(value => value >= "2000-01-01T00:00:00.000Z"),
});

const allocation = z.int().positive().max(Math.floor(Number.MAX_SAFE_INTEGER / GiB));
const instances = z.object({
  Marker: z.string().min(1).max(2048).optional(),
  DBInstances: z.array(z.object({
    DBInstanceArn: z.string().max(128), DBInstanceIdentifier: z.string().max(63),
    AllocatedStorage: allocation, InstanceCreateTime: utc, Engine: z.string().max(64),
    DBClusterIdentifier: z.string().optional(), AdditionalStorageVolumes: z.array(z.unknown()).max(0).optional(),
  })).max(1),
});
const bytes = z.int().nonnegative();
const metric = z.object({
  Label: z.literal("FreeStorageSpace"),
  Datapoints: z.array(z.object({ Timestamp: aligned, Minimum: bytes, Unit: z.literal("Bytes") })).max(maxMinutes),
});
const failure = z.enum(["timeout", "not_found", "unavailable", "access_denied", "rate_limited", "malformed"]);
const dbGap = failure.or(z.enum(["pagination", "empty", "wrong_source", "unsupported", "new_instance"]));
const metricGap = failure.or(z.enum(["invalid_window", "above_allocation"]));
const samples = z.array(z.strictObject({ at: aligned, minimumBytes: bytes })).max(maxMinutes);
const base = z.strictObject({ scope: z.string().length(64), start: aligned, end: aligned });
const evidence = z.union([
  base.extend({ allocatedGiB: z.null(), gap: dbGap, samples: z.null() }),
  base.extend({ allocatedGiB: allocation, gap: metricGap, samples: z.null() }),
  base.extend({ allocatedGiB: allocation, gap: z.null(), samples }),
]);

function binding({ instanceArn, asOf }: z.infer<typeof policy>, { minutes }: z.infer<typeof request>) {
  const scope = createHash("sha256").update(instanceArn).digest("hex");
  return { scope, start: new Date(Date.parse(asOf) - minutes * minute).toISOString(), end: asOf };
}

function check(rows: z.infer<typeof samples>, window: z.infer<typeof base>, allocatedGiB: number): z.infer<typeof metricGap> | null {
  let previous = "";
  for (const row of rows) {
    if (row.at <= previous || row.at < window.start || row.at >= window.end) return "invalid_window";
    if (row.minimumBytes > allocatedGiB * GiB) return "above_allocation";
    previous = row.at;
  }
  return null;
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal) {
  const config = policy.parse(host);
  const window = binding(config, request.parse(args));
  const noDb = (gap: z.infer<typeof dbGap>) => ({ ...window, allocatedGiB: null, gap, samples: null });
  const result = await observe(reader, signal, instances, "DescribeDBInstances", { DBInstanceIdentifier: config.instanceArn });
  if (result.state !== "observed") return noDb(result.state);
  if (result.value.Marker) return noDb("pagination");
  const [db] = result.value.DBInstances;
  if (!db) return noDb("empty");
  if (db.DBInstanceArn !== config.instanceArn || db.DBInstanceIdentifier !== config.instanceArn.split(":").at(-1))
    return noDb("wrong_source");
  if (db.DBClusterIdentifier !== undefined || !["postgres", "mysql", "mariadb"].includes(db.Engine))
    return noDb("unsupported");
  if (db.InstanceCreateTime > window.start) return noDb("new_instance");

  const allocatedGiB = db.AllocatedStorage;
  const noMetric = (gap: z.infer<typeof metricGap>) => ({ ...window, allocatedGiB, gap, samples: null });
  const observations = await observe(reader, signal, metric, "GetMetricStatistics", {
    Namespace: "AWS/RDS", MetricName: "FreeStorageSpace", Period: "60", Unit: "Bytes",
    "Dimensions.member.1.Name": "DBInstanceIdentifier", "Dimensions.member.1.Value": db.DBInstanceIdentifier,
    "Statistics.member.1": "Minimum", StartTime: window.start, EndTime: window.end,
  });
  if (observations.state !== "observed") return noMetric(observations.state);
  const rows = observations.value.Datapoints.map(p => ({ at: p.Timestamp, minimumBytes: p.Minimum }))
    .sort((a, b) => a.at.localeCompare(b.at));
  const gap = check(rows, window, allocatedGiB);
  return gap ? noMetric(gap) : { ...window, allocatedGiB, gap: null, samples: rows };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const config = policy.safeParse(host), input = request.safeParse(args), result = evidence.safeParse(raw);
  if (!config.success || !input.success || !result.success) return null;
  const window = binding(config.data, input.data);
  const { scope, start, end, allocatedGiB, samples: rows, gap } = result.data;
  if (scope !== window.scope || start !== window.start || end !== window.end) return null;
  if (gap !== null) return { ...result.data, lastMinuteMinimumBytes: null,
    answer: (allocatedGiB === null ? "RDS allocation " : "FreeStorageSpace ") + gap };
  if (check(rows, window, allocatedGiB)) return null;

  // Compare only the last complete period. Never substitute an older observation or a missing zero.
  const last = rows.at(-1);
  const lastMinuteMinimumBytes = last && Date.parse(last.at) === Date.parse(end) - minute ? last.minimumBytes : null;
  const coverage = rows.length + "/" + input.data.minutes + " minutes observed";
  const percent = lastMinuteMinimumBytes === null ? null : lastMinuteMinimumBytes * 100 / (allocatedGiB * GiB);
  const display = percent !== null && percent > 0 && percent < 0.01 ? "<0.01" : percent?.toFixed(2);
  const answer = percent === null ? "Last minute unavailable" :
    "Last minute minimum free " + display + "% of " + allocatedGiB + " GiB allocated";
  return { ...result.data, lastMinuteMinimumBytes, answer: answer + ", " + coverage };
}
