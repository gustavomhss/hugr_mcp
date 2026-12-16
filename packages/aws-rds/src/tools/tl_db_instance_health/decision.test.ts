import { expect, it } from "vitest";
import { analyze, answer, input, source } from "./decision.js";

const q = { asOf: 7200, thresholdPercent: 10, horizonSeconds: 7200 };
const readings = [180,160,140].map((freeMiB,i) => ({ volume: "V", at: 3600*i, freeMiB, capacityMiB: 1000 }));
const d = source.parse({ account: "acct", coverage: "complete", intervalSeconds: 3600, volumes: ["V"], readings });
const check = (data = d) => answer.parse(analyze(q, data)).volumes[0];
it("projects only the stable contiguous suffix", () => {
  expect(check({ ...d, readings: [...readings.slice().reverse(), readings[0]!] })).toMatchObject({
    state: "within", secondsToThreshold: 7200, declineMiBPerInterval: 20,
  });
  expect(check({ ...d, readings: d.readings.map(r => r.at === 7200 ? { ...r, capacityMiB: 1200 } : r) }))
    .toMatchObject({ state: "resized", secondsToThreshold: null });
  expect(analyze({ ...q, horizonSeconds: 7199 }, d).volumes[0]?.state).toBe("beyond");
});
it("withholds extrapolation for gaps, partial records or conflicts", () => {
  expect(check({ ...d, coverage: "partial" })?.state).toBe("partial");
  expect(check({ ...d, readings: d.readings.filter(r => r.at !== 3600) })?.state).toBe("gap");
  expect(check({ ...d, readings: [...d.readings, { ...d.readings[0]!, freeMiB: 40 }] })?.state).toBe("conflict");
  expect(check({ ...d, readings: [] })?.state).toBe("missing");
  expect(input.safeParse({ ...q, thresholdPercent: 101 }).success).toBe(false);
});

it("resolves strict whole-MiB headroom at a fractional threshold and varying rates", () => {
  const varied = { ...d, readings: [190,160,140].map((freeMiB,i) => ({ ...readings[i]!, freeMiB })) };
  expect(check()?.horizonBufferMiB).toEqual({ slowest: 1, fastest: 1 });
  const project = (horizonSeconds: number) => answer.parse(analyze({ ...q, horizonSeconds }, varied)).volumes[0];
  expect(project(7199)).toMatchObject({ state: "inconclusive", horizonBufferMiB: { slowest: 0, fastest: 20 } });
  expect(project(7200)?.horizonBufferMiB).toEqual({ slowest: 1, fastest: 21 });
  expect(check({ ...varied, readings: varied.readings.map(r => ({ ...r, capacityMiB: 1011 })) })
    ?.horizonBufferMiB).toEqual({ slowest: 2, fastest: 22 });
  expect(check({ ...varied, coverage: "partial" })?.horizonBufferMiB).toBeUndefined();
  expect(check({ ...d, readings: readings.slice(1) })?.horizonBufferMiB).toBeUndefined();
});
it("keeps very large hypothetical deficits exact even when more than the capacity", () => {
  const large = { ...d, intervalSeconds: 1, readings: [100000000,30000001,20000000]
    .map((freeMiB, i) => ({ volume: "V", at: 7198 + i, capacityMiB: 100000000, freeMiB })) };
  const result = answer.parse(analyze({ ...q, horizonSeconds: 31536000 }, large));
  expect(result.volumes[0]?.horizonBufferMiB?.fastest).toBe(69999999 * 31536000 - 10000000 + 1);
});
