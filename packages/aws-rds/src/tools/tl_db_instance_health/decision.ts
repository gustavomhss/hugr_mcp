import { z } from "zod";

const alias = z.string().min(1).max(24).regex(/^[A-Za-z][A-Za-z0-9_-]*$/);
const time = z.number().int().min(0).max(4_102_444_799);
const coverage = z.enum(["complete", "partial", "unavailable"]);

export const description = "Which volumes could reach the free-space threshold within the horizon? Conditional on unchanged capacity and a steady observed decline, not a forecast.";
export const input = z.strictObject({
  asOf: time.describe("Required latest sample time in Unix seconds"),
  thresholdPercent: z.number().int().min(0).max(100).describe("Inclusive free-space threshold in percent"),
  horizonSeconds: z.number().int().min(0).max(31536000).describe("Review horizon in seconds from asOf"),
});
const size = z.number().int().min(0).max(100_000_000);
export const source = z.strictObject({
  account: alias, coverage, intervalSeconds: z.number().int().min(1).max(86400),
  volumes: z.array(alias).max(24),
  readings: z.array(z.strictObject({
    volume: alias, at: time, capacityMiB: size, freeMiB: size.nullable(),
  })).max(144),
});
const duration = z.int().min(0).max(8_640_000_000_000);
const row = z.strictObject({
  volume: alias, samples: z.number().int().min(0).max(144),
  capacityMiB: size.nullable(), freeMiB: size.nullable(),
  declineMiBPerInterval: size.nullable(),
  secondsToThreshold: duration.nullable(),
  horizonBufferMiB: z.strictObject({
    slowest: z.int().min(0).max(3_153_600_100_000_001),
    fastest: z.int().min(0).max(3_153_600_100_000_001),
  }).optional().describe("Extra whole MiB free now needed to stay strictly above threshold through the horizon at fixed capacity"),
  scenarioSeconds: z.strictObject({ earliest: duration, latest: duration }).optional(),
  state: z.enum(["within", "beyond", "already_low", "partial", "missing", "stale",
    "conflict", "resized", "gap", "insufficient", "inconsistent", "inconclusive"]),
});
export const answer = z.strictObject({
  account: alias, coverage, intervalSeconds: z.number().int().min(1).max(86400),
  volumes: z.array(row).max(24),
});

export function analyze(query: z.infer<typeof input>, data: z.infer<typeof source>): z.infer<typeof answer> {
  const { asOf, thresholdPercent, horizonSeconds } = query;
  const { account, coverage, intervalSeconds } = data;
  const volumes = [...new Set(data.volumes)].sort().map<z.infer<typeof row>>(volume => {
    const readings = data.readings.filter(r => r.volume === volume && r.at <= asOf)
      .sort((a,b) => b.at - a.at);
    const unique = readings.filter((r,i) => r.at !== readings[i-1]?.at);
    const latest = unique[0];
    const result: z.infer<typeof row> = {
      volume, samples: 0, capacityMiB: latest?.capacityMiB ?? null, freeMiB: latest?.freeMiB ?? null,
      declineMiBPerInterval: null, secondsToThreshold: null, state: "missing",
    };
    if (readings.some((r,i) => !r.capacityMiB || (r.freeMiB !== null && r.freeMiB > r.capacityMiB) ||
        (r.at === readings[i-1]?.at && r.freeMiB !== readings[i-1]?.freeMiB) ||
        (r.at === readings[i-1]?.at && r.capacityMiB !== readings[i-1]?.capacityMiB)))
      return { ...result, state: "conflict", capacityMiB: null, freeMiB: null };
    if (coverage !== "complete") return { ...result, state: "partial" };
    if (!latest || latest.freeMiB === null) return result;
    if (latest.at !== asOf) return { ...result, state: "stale" };

    // Retain only the contiguous, constant-capacity suffix ending at asOf.
    let stop: "insufficient" | "gap" | "resized" = "insufficient";
    for (const r of unique) {
      if (r.capacityMiB !== latest.capacityMiB) { stop = "resized"; break; }
      if (r.freeMiB === null || asOf - r.at !== result.samples * intervalSeconds) { stop = "gap"; break; }
      result.samples++;
    }
    const margin = latest.freeMiB * 100 - thresholdPercent * latest.capacityMiB;
    if (margin <= 0) return { ...result, state: "already_low", secondsToThreshold: 0 };
    if (result.samples < 3) return { ...result, state: stop };
    const declines = unique.slice(1, result.samples).map((r,i) => r.freeMiB! - unique[i]!.freeMiB!);
    const decline = Math.min(...declines), fastest = Math.max(...declines);
    if (decline <= 0) return { ...result, state: "inconsistent" };
    // Strict inequality at the inclusive horizon. Use integer arithmetic:
    // maximum decline times maximum horizon times 100 exceeds safe integers.
    const buffer = (rate: number) => {
      const deficit = BigInt(rate) * BigInt(horizonSeconds) * 100n - BigInt(margin) * BigInt(intervalSeconds);
      return deficit < 0n ? 0 : Number(deficit / (100n * BigInt(intervalSeconds)) + 1n);
    };
    result.horizonBufferMiB = { slowest: buffer(decline), fastest: buffer(fastest) };
    const seconds = Math.ceil(margin * intervalSeconds / (100 * decline));
    if (fastest !== decline) {
      const earliest = Math.ceil(margin * intervalSeconds / (100 * fastest));
      return { ...result, scenarioSeconds: { earliest, latest: seconds },
        state: seconds <= horizonSeconds ? "within" : earliest > horizonSeconds ? "beyond" : "inconclusive" };
    }
    return { ...result, declineMiBPerInterval: decline, secondsToThreshold: seconds,
      state: seconds <= horizonSeconds ? "within" : "beyond" };
  });
  return { account, coverage, intervalSeconds, volumes };
}
