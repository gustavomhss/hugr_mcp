import { describe, expect, it } from "vitest";
import { analyze, answer, input, source } from "./decision.js";

const query = input.parse({ project: "demo", start: 600, minutes: 3, reviewAtPercent: 90 });
const client = { pool: "primary", side: "client" } as const;
const server = { ...client, side: "server" } as const;
const other = { ...client, pool: "other" };
const use = (minute: number, connections = 90, capacity = 100) => ({ ...client, minute, connections, capacity });
const queue = (minute: number, waiting = 1) => ({ ...client, minute, waiting });
function data() {
  return source.parse({
    project: "demo", series: [client],
    utilization: { coverage: "complete", rows: [use(720, 96), use(600, 95)] },
    queues: { coverage: "complete", rows: [queue(600, 2), queue(720)] },
  });
}

describe("pool minute decisions", () => {
  it("splits both runs across an unmeasured minute, regardless of row order", () => {
    const runs = [
      { start: 600, minutes: 1, peakWaiting: 2, peakWaitingMinute: 600, maxUtilizationPercent: 95 },
      { start: 720, minutes: 1, peakWaiting: 1, peakWaitingMinute: 720, maxUtilizationPercent: 96 },
    ];
    expect(answer.parse(analyze(query, data()))).toEqual({
      decision: "inconclusive",
      capacitySensitivity: [{ ...client, observedLowerBound: 0, minimumAddedSlots: null,
        bindingPairStart: null, queuedBelowThreshold: [] }],
      series: [{ ...client, highUtilization: runs, highWithQueue: runs,
        gaps: [{ minute: 660, utilization: "missing", queue: "missing" }] }],
    });
  });

  it("counts inclusive threshold readings once and excludes the end boundary", () => {
    const d = data();
    d.utilization.rows.push(use(660), use(660), use(780));
    d.queues.rows.push(queue(660), queue(660), queue(780));
    expect(analyze(query, d)).toMatchObject({
      decision: "persistent_observed", series: [{ highWithQueue: [{ start: 600, minutes: 3 }], gaps: [] }],
    });
  });

  it("does not transfer queues between pools or sides, or turn missing evidence into zero", () => {
    const d = data();
    d.series.push(other, server);
    d.utilization.rows.push(use(660));
    d.queues.rows.push({ ...queue(660), ...other }, { ...queue(660), ...server });
    const result = analyze(query, source.parse(d));
    expect(result.series.map(r => [r.pool, r.side, r.highWithQueue.length])).toEqual([
      ["other", "client", 0], ["primary", "client", 2], ["primary", "server", 0],
    ]);
    expect(result.series[1]).toMatchObject({
      highUtilization: [{ start: 600, minutes: 3 }], gaps: [{ minute: 660, queue: "missing" }],
    });
  });

  it("retains conflicts and zero capacity as gaps independently", () => {
    const d = data();
    d.utilization.rows.push(use(660, 1, 0), use(600, 95, 101));
    d.queues.rows.push(queue(660), queue(720, 0));
    const result = analyze(query, d);
    expect(result).toMatchObject({ decision: "inconclusive", series: [{ highWithQueue: [], gaps: [
      { minute: 600, utilization: "conflict", queue: "known" },
      { minute: 660, utilization: "zero_capacity", queue: "known" },
      { minute: 720, utilization: "known", queue: "conflict" },
    ] }] });
    d.utilization.rows.reverse();
    d.queues.rows.reverse();
    expect(analyze(query, d)).toEqual(result);
  });

  it("compares before rounding and withholds negative conclusions under partial coverage", () => {
    const d = data();
    d.utilization.rows.push(use(660, 899_999_999, 1_000_000_000));
    d.queues.rows.push(queue(660));
    expect(analyze(query, d).decision).toBe("no_persistence_observed");
    d.queues.coverage = "partial";
    expect(analyze(query, d).decision).toBe("inconclusive");
    d.utilization.rows[2] = use(660);
    expect(analyze(query, d).decision).toBe("persistent_observed");
    d.queues.rows[2] = queue(660, 0);
    expect(analyze(query, d).series[0]?.highWithQueue).toHaveLength(2);
  });

  it("bounds alternating episodes and accounts for silent series", () => {
    const d = data();
    d.series.push(server);
    d.utilization.rows = Array.from({ length: 10 }, (_, i) => use(600 + i * 60, i % 2 ? 0 : 100));
    d.queues.rows = d.utilization.rows.map(r => queue(r.minute));
    const result = answer.parse(analyze({ ...query, minutes: 10 }, d));
    expect(result.series[0]?.highWithQueue).toHaveLength(5);
    expect(result.series[1]?.gaps).toHaveLength(10);
  });

  it("rejects foreign scope, ambiguous selection, misaligned times and invalid counts", () => {
    expect(() => analyze({ ...query, project: "elsewhere" }, data())).toThrow();
    expect(input.safeParse({ ...query, start: 601 }).success).toBe(false);
    expect(input.safeParse({ ...query, minutes: 11 }).success).toBe(false);
    expect(input.safeParse({ ...query, reviewAtPercent: 0 }).success).toBe(false);
    expect(source.safeParse({ ...data(), series: [client, client] }).success).toBe(false);
    expect(source.safeParse({ ...data(), series: [other] }).success).toBe(false);
    for (const row of [queue(601), queue(600, -1), queue(600, 1.5)]) {
      expect(source.safeParse({ ...data(), queues: { coverage: "complete", rows: [row] } }).success).toBe(false);
    }
  });
});

it("finds the smallest uniform increment breaking every adjacent pair, including ties", () => {
  const d = data();
  // Individual increments at 90% are 1, 11, 6, 6, 0. The peak alone is too conservative.
  d.utilization.rows = [use(600), use(660, 99), use(720, 95), use(780, 95), use(840, 89)];
  d.queues.rows = d.utilization.rows.map(r => queue(r.minute));
  const q = { ...query, minutes: 5 };
  const observed = analyze(q, d);
  expect(observed.capacitySensitivity).toEqual([{ ...client, observedLowerBound: 6, minimumAddedSlots: 6,
    bindingPairStart: 660, queuedBelowThreshold: [840] }]);
  for (const extra of [5, 6]) {
    const replay = structuredClone(d);
    replay.utilization.rows.forEach(r => { r.capacity += extra; });
    expect(analyze(q, replay).decision).toBe(extra === 5 ? "persistent_observed" : "no_persistence_observed");
  }
  d.queues.rows.pop();
  expect(analyze(q, d).capacitySensitivity?.[0]).toMatchObject({ minimumAddedSlots: null, observedLowerBound: 6 });
  d.queues.rows.push(queue(720, 0));
  expect(analyze(q, d).capacitySensitivity?.[0]).toMatchObject({ bindingPairStart: 600, observedLowerBound: 1 });
});
