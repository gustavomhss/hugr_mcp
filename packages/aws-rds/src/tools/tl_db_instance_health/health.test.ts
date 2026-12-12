import { expect, it, vi } from "vitest";
import { read, review } from "./health.js";

const host = { instanceArn: "arn:aws:rds:us-east-1:000000000000:db:demo", asOf: "2026-11-01T04:00:00.000Z" };
const args = { minutes: 3 }, signal = new AbortController().signal;
const db = {
  DBInstanceIdentifier: "demo", DBInstanceArn: host.instanceArn, Engine: "mysql", AllocatedStorage: 64,
  InstanceCreateTime: "2026-09-01T00:00:00.000Z", DBName: "private-fixture",
};
const described = { DBInstances: [db] };
const first = { Timestamp: "2026-11-01T03:57:00.000Z", Minimum: 0, Unit: "Bytes" };
const last = { ...first, Timestamp: "2026-11-01T03:59:00.000Z", Minimum: 2 ** 33 };
const metric = { Label: "FreeStorageSpace", Datapoints: [last, first], metadata: "private-fixture" };
function collect(value: unknown) {
  return read({ get: vi.fn().mockResolvedValueOnce(described).mockResolvedValueOnce(value) }, host, args, signal);
}

it("pins the DB and query, sorts minute minima, reports sparse coverage and removes raw fields", async () => {
  const get = vi.fn().mockResolvedValueOnce(described).mockResolvedValueOnce(metric);
  const result = await read({ get }, host, args, signal);
  expect(get.mock.calls).toEqual([
    ["DescribeDBInstances", { DBInstanceIdentifier: host.instanceArn }, signal],
    ["GetMetricStatistics", {
      Namespace: "AWS/RDS", MetricName: "FreeStorageSpace", Period: "60", Unit: "Bytes",
      "Dimensions.member.1.Name": "DBInstanceIdentifier", "Dimensions.member.1.Value": "demo",
      "Statistics.member.1": "Minimum", StartTime: first.Timestamp, EndTime: host.asOf,
    }, signal],
  ]);
  expect(JSON.stringify(result)).not.toContain("private-fixture");
  expect(JSON.stringify(result)).not.toContain(host.instanceArn);
  expect(review(host, args, result)).toMatchObject({
    samples: [{ at: first.Timestamp, minimumBytes: 0 }, { at: last.Timestamp, minimumBytes: 8589934592 }],
    answer: "Last minute minimum free 12.50% of 64 GiB allocated, 2/3 minutes observed",
  });
});

it("makes no reads with invalid policy, unbounded window or scope override", async () => {
  const get = vi.fn();
  for (const [config, input] of [
    [{ ...host, instanceArn: host.instanceArn + "--name" }, args],
    [{ ...host, asOf: "2026-11-01T04:00:01.000Z" }, args],
    [{ ...host, asOf: "2026-11-31T04:00:00.000Z" }, args],
    [host, { ...args, instanceArn: host.instanceArn }], [host, { minutes: 0 }],
    [host, { minutes: 16 }], [host, { minutes: 1.2 }],
  ]) await expect(read({ get }, config, input, signal)).rejects.toThrow();
  expect(get).not.toHaveBeenCalled();
});

it.each([
  [{ DBInstances: [] }, "empty"], [{ DBInstances: [db, db] }, "malformed"],
  [{ ...described, Marker: "next" }, "pagination"],
  [{ DBInstances: [{ ...db, DBInstanceArn: host.instanceArn.replace("east", "west") }] }, "wrong_source"],
  [{ DBInstances: [{ ...db, DBInstanceIdentifier: "other" }] }, "wrong_source"],
  [{ DBInstances: [{ ...db, Engine: "aurora-mysql" }] }, "unsupported"],
  [{ DBInstances: [{ ...db, DBClusterIdentifier: "cluster" }] }, "unsupported"],
  [{ DBInstances: [{ ...db, AdditionalStorageVolumes: [{}] }] }, "malformed"],
  [{ DBInstances: [{ ...db, InstanceCreateTime: last.Timestamp }] }, "new_instance"],
  [{ DBInstances: [{ ...db, AllocatedStorage: 0 }] }, "malformed"],
] as const)("stops before CloudWatch for unsuitable metadata %#", async (response, gap) => {
  const get = vi.fn().mockResolvedValue(response);
  const result = await read({ get }, host, args, signal);
  expect(get).toHaveBeenCalledTimes(1);
  expect(review(host, args, result)).toMatchObject({ gap, allocatedGiB: null, lastMinuteMinimumBytes: null });
});

it.each([
  [{ ...metric, Label: "FreeLocalStorage" }, "malformed"],
  [{ ...metric, Datapoints: [first, first] }, "invalid_window"],
  [{ ...metric, Datapoints: [{ ...first, Timestamp: host.asOf }] }, "invalid_window"],
  [{ ...metric, Datapoints: [{ ...first, Timestamp: "2026-11-01T03:56:00.000Z" }] }, "invalid_window"],
  [{ ...metric, Datapoints: [{ ...last, Minimum: 64 * 2 ** 30 + 1 }] }, "above_allocation"],
  [{ ...metric, Datapoints: [{ ...last, Unit: "Percent" }] }, "malformed"],
  [{ ...metric, Datapoints: [{ ...last, Minimum: -1 }] }, "malformed"],
  [{ ...metric, Datapoints: Array(16).fill(last) }, "malformed"],
] as const)("withholds comparisons for invalid observations %#", async (response, gap) => {
  const result = await collect(response);
  expect(review(host, args, result)).toMatchObject({ gap, allocatedGiB: 64, lastMinuteMinimumBytes: null });
});

it("distinguishes stale and absent samples from zero or a tiny free amount", async () => {
  for (const Datapoints of [[], [first]]) {
    const result = await collect({ ...metric, Datapoints });
    expect(review(host, args, result)?.answer).toBe("Last minute unavailable, " + Datapoints.length + "/3 minutes observed");
  }
  for (const [Minimum, expected] of [[0, "0.00"], [1, "<0.01"], [64 * 2 ** 30, "100.00"]]) {
    const result = await collect({ ...metric, Datapoints: [{ ...last, Minimum }] });
    expect(review(host, args, result)?.answer).toBe("Last minute minimum free " + expected + "% of 64 GiB allocated, 1/3 minutes observed");
  }
});

it.each(["access_denied", "timeout", "unavailable", "not_found", "rate_limited"])("preserves %s at either stage", async reason => {
  const error = Object.assign(Error("private-fixture"), { reason });
  for (const allocationRead of [true, false]) {
    const get = vi.fn();
    if (allocationRead) get.mockResolvedValueOnce(described);
    get.mockRejectedValueOnce(error);
    const result = await read({ get }, host, args, signal);
    expect(JSON.stringify(result)).not.toContain("private-fixture");
    expect(review(host, args, result)).toMatchObject({ gap: reason, allocatedGiB: allocationRead ? 64 : null });
    expect(review(host, args, { ...result, gap: null })).toBeNull();
  }
});

it("rejects forged scope, input, times, order, impossible values and injected verdicts", async () => {
  const result = await collect(metric);
  const [a, b] = result.samples!;
  expect(review({ ...host, instanceArn: host.instanceArn + "2" }, args, result)).toBeNull();
  expect(review({ ...host, asOf: last.Timestamp }, args, result)).toBeNull();
  expect(review(host, { minutes: 4 }, result)).toBeNull();
  for (const patch of [
    { answer: "healthy" }, { gap: "unknown", samples: null }, { gap: "timeout" }, { allocatedGiB: null },
    { samples: [a, a] }, { samples: [b, a] }, { samples: [{ ...b, percent: 100 }] },
    { samples: [{ ...b, at: host.asOf }] }, { allocatedGiB: 1 }, { start: last.Timestamp },
  ]) expect(review(host, args, { ...result, ...patch })).toBeNull();
});

it("propagates cancellation before and during either read", async () => {
  for (const step of [0, 1, 2]) {
    const controller = new AbortController();
    if (!step) controller.abort();
    let calls = 0;
    const get = async () => {
      if (++calls === step) controller.abort();
      return calls === 1 ? described : metric;
    };
    await expect(read({ get }, host, args, controller.signal)).rejects.toThrow();
    expect(calls).toBe(step);
  }
});
