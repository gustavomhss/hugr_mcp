// Isolated metric alarm pilot. The reader is bound to the ARN's account and region.
// StateUpdate history is by name and can outlive an alarm. It is not a sample series.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";

const limit = 20;
const alarmName = z.string().regex(/^[A-Za-z0-9_.-]{1,255}$/);
export const request = z.strictObject({ alarmName });
export const policy = z.strictObject({
  alarmArn: z.string().regex(/^arn:aws:cloudwatch:[a-z]{2}-[a-z]+-\d+:\d{12}:alarm:[A-Za-z0-9_.-]{1,255}$/),
  end: z.int().min(3600).max(253402300799),
});
const binding = z.object({ host: policy, args: request })
  .refine(({ host, args }) => host.alarmArn.endsWith(":alarm:" + args.alarmName));

const state = z.enum(["ALARM", "OK", "INSUFFICIENT_DATA"]);
const evaluation = z.enum(["PARTIAL_DATA", "EVALUATION_ERROR", "EVALUATION_FAILURE"]);
const failure = z.enum(["access_denied", "not_found", "unavailable", "rate_limited", "timeout", "malformed"]);
const states = z.object({ stateValue: state });
const data = z.object({ version: z.literal("1.0"), oldState: states, newState: states });

function decode(text: string | undefined) {
  if (!text) return null;
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return null; }
  const result = data.safeParse(raw);
  return result.success ? { from: result.data.oldState.stateValue, to: result.data.newState.stateValue } : null;
}

function schemas({ alarmArn, end }: z.infer<typeof policy>, name: string) {
  const timestamp = z.number().nonnegative().max(end);
  const at = timestamp.min(end - 3600);
  const current = {
    StateValue: state, StateUpdatedTimestamp: timestamp, EvaluationState: evaluation.optional(),
  };
  const alarms = z.object({
    MetricAlarms: z.array(z.object({
      AlarmName: z.literal(name), AlarmArn: z.literal(alarmArn), ...current,
    })).max(1),
    CompositeAlarms: z.array(z.never()).max(0).optional(),
    LogAlarms: z.array(z.never()).max(0).optional(),
    NextToken: z.string().min(1).optional(),
  });
  const item = z.object({
    AlarmName: z.literal(name), AlarmType: z.literal("MetricAlarm").optional(),
    HistoryItemType: z.literal("StateUpdate"), Timestamp: at,
    HistoryData: z.string().max(4095).optional(), AlarmContributorId: z.never().optional(),
  });
  const page = z.object({
    AlarmHistoryItems: z.array(item).max(limit), NextToken: z.string().min(1).optional(),
  });
  const rows = z.array(z.strictObject({
    at, change: z.strictObject({ from: state, to: state }).nullable(),
  })).max(limit).refine(list => list.every((row, i) => !i || list[i - 1]!.at > row.at));
  const history = z.union([failure, z.strictObject({ rows, truncated: z.boolean() })]);
  const observation = z.union([failure, z.literal("truncated"), z.strictObject({ ...current, history })]);
  const evidence = z.strictObject({ alarmArn: z.literal(alarmArn), end: z.literal(end), observation });
  return { alarms, page, history, evidence };
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal) {
  const { host: scope, args: { alarmName: name } } = binding.parse({ host, args });
  const schema = schemas(scope, name);
  const result = await observe(reader, signal, schema.alarms, "DescribeAlarms", {
    AlarmNames: name, MaxRecords: "1",
  });
  if (result.state !== "observed") return { ...scope, observation: result.state };
  const alarm = result.value.MetricAlarms[0];
  if (result.value.NextToken) return { ...scope, observation: "truncated" as const };
  if (!alarm) return { ...scope, observation: "not_found" as const };

  const history = await observe(reader, signal, schema.page, "DescribeAlarmHistory", {
    AlarmName: name, HistoryItemType: "StateUpdate", ScanBy: "TimestampDescending",
    StartDate: String(scope.end - 3600), EndDate: String(scope.end), MaxRecords: String(limit),
  });
  const parsed = schema.history.safeParse(history.state !== "observed" ? history.state : {
    truncated: !!history.value.NextToken,
    rows: history.value.AlarmHistoryItems.map(row => ({ at: row.Timestamp, change: decode(row.HistoryData) })),
  });
  const { AlarmName, AlarmArn, ...current } = alarm;
  return { ...scope, observation: {
    ...current, history: parsed.success ? parsed.data : "malformed" as const,
  } };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const input = binding.safeParse({ host, args });
  if (!input.success) return null;
  const checked = schemas(input.data.host, input.data.args.alarmName).evidence.safeParse(raw);
  if (!checked.success) return null;
  const { observation } = checked.data;
  if (typeof observation === "string") return { answer: "alarm " + observation, ...checked.data };
  const { StateValue, EvaluationState, history } = observation;
  const label = StateValue + (EvaluationState ? " (" + EvaluationState + ")" : "");
  if (typeof history === "string") return { answer: label + ", history " + history, ...checked.data };

  const { rows, truncated } = history;
  const gaps: string[] = [];
  if (truncated) gaps.push("truncated");
  if (rows.some(row => !row.change)) gaps.push("unknown update");
  if (rows.some(({ change }, i) => {
    const newer = rows[i - 1]?.change;
    return change && newer && change.to !== newer.from;
  })) gaps.push("discontinuous history");
  const latest = rows[0];
  if (latest && (latest.at > observation.StateUpdatedTimestamp ||
      (latest.change && latest.change.to !== StateValue))) gaps.push("snapshot mismatch");
  const entries = rows.filter(({ change }) => change?.to === "ALARM" && change.from !== "ALARM");
  const answer = label + ", updates " + rows.length + ", observed ALARM entries " + entries.length +
    (gaps.length ? ", " + gaps.join(", ") : "");
  return { answer, ...checked.data, gaps, latestAlarmEntry: entries[0]?.at ?? null };
}
