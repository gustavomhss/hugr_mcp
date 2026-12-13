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
