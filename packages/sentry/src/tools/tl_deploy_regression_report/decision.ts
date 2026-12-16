import { z } from "zod";

export const description =
  "For the same route and rollout interval, was the observed request error rate higher on the selected release than its predecessor? Compares assigned traffic and tests if unassigned requests could change the direction. No attribution of cause.";

const alias = z.string().min(1).max(24).regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/);
const interval = {
  start: z.int().min(0).max(253402300799).describe("Inclusive Unix seconds"),
  end: z.int().min(1).max(253402300800).describe("Exclusive Unix seconds"),
};
const volume = z.int().min(0).max(1_000_000);
const counter = z.strictObject({
  route: alias, ...interval,
  version: alias.nullable().describe("Observed serving version, null for unassigned traffic"),
  requests: volume.describe("Distinct requests in this route, interval and version partition"),
  withError: volume.describe("Distinct requests with one or more errors"),
}).refine(r => r.start < r.end && r.withError <= r.requests);

export const input = z.strictObject({
  release: alias.describe("Target release alias in the host project"),
  environment: alias.describe("Deployment environment alias"),
});

export const source = z.strictObject({
  minimumRequests: volume.min(1).optional(),
  deployment: z.strictObject({
    environment: alias, release: alias, previous: alias, ...interval,
  }).refine(d => d.start < d.end && d.previous !== d.release),
  traffic: z.strictObject({
    environment: alias,
    coverage: z.enum(["complete", "partial", "unavailable"]).describe("Coverage of the deployment traffic export"),
    counters: z.array(counter).max(24).describe("One final count per route, interval and observed version. Use identical interval boundaries across versions."),
  }).refine(t => t.coverage !== "unavailable" || !t.counters.length),
});

const rate = z.strictObject({
  requests: volume, withError: volume, ratePercent: z.number().min(0).max(100).nullable(),
});
export const answer = z.strictObject({
  state: z.enum(["observed", "partial", "unavailable", "scope_mismatch", "conflict", "no_data", "no_pair"]),
  outsideWindow: z.int().min(0).max(24),
  duplicates: z.int().min(0).max(24),
  windows: z.array(z.strictObject({
    route: alias, ...interval,
    release: rate.nullable(), previous: rate.nullable(),
    unknownVersionRequests: volume,
    unknownVersionWithError: volume.optional(),
    unassignedBounds: z.strictObject({
      minDeltaPoints: z.number().min(-100).max(100),
      maxDeltaPoints: z.number().min(-100).max(100),
      direction: z.enum(["higher", "lower", "equal", "ambiguous"]),
    }).optional().describe("Worst and best release-minus-previous error rate deltas in percentage points over all allocations of unknown-version traffic. Not a confidence interval."),
    otherVersionRequests: z.int().min(0).max(24_000_000),
    deltaPercentagePoints: z.number().min(-100).max(100).nullable(),
    minimumRequests: volume.min(1).optional(), sufficientVolume: z.boolean().nullable().optional(),
    assignedRate: z.enum(["higher", "lower", "equal", "inconclusive"]),
  })).max(24),
});

type Counter = z.infer<typeof counter>;
type Result = z.infer<typeof answer>;

function summarize(row: Counter | undefined) {
  if (!row) return null;
  const { requests, withError } = row;
  return { requests, withError, ratePercent: requests ? 100 * withError / requests : null };
}

// Each extra error increases its assigned rate, each non-error decreases it.
// Opposite allocations therefore realize both endpoints without guessing a mix.
function sensitivity(release: z.infer<typeof rate>, previous: z.infer<typeof rate>, unknown: Counter) {
  const errors = unknown.withError, healthy = unknown.requests - errors;
  const delta = (a: number, n: number, b: number, m: number) => 100 * (a * m - b * n) / (n * m);
  const minDeltaPoints = delta(release.withError, release.requests + healthy,
    previous.withError + errors, previous.requests + errors);
  const maxDeltaPoints = delta(release.withError + errors, release.requests + errors,
    previous.withError, previous.requests + healthy);
  const direction = minDeltaPoints > 0 ? "higher" : maxDeltaPoints < 0 ? "lower"
    : minDeltaPoints === maxDeltaPoints ? "equal" : "ambiguous";
  return { minDeltaPoints, maxDeltaPoints, direction } as const;
}

export function analyze(query: z.infer<typeof input>, data: z.infer<typeof source>): Result {
  const { deployment: d, traffic } = data;
  const empty = (state: Result["state"]): Result => ({ state, windows: [], duplicates: 0, outsideWindow: 0 });
  if (query.environment !== d.environment || traffic.environment !== d.environment || query.release !== d.release)
    return empty("scope_mismatch");
  if (traffic.coverage === "unavailable") return empty("unavailable");

  // Host counters are final partition totals. Repeated exports never add volume.
  const groups = new Map<string, Map<string | null, Counter>>();
  let outsideWindow = 0;
  let duplicates = 0;
  for (const row of traffic.counters) {
    if (row.end <= d.start || row.start >= d.end) {
      outsideWindow++;
      continue;
    }
    // A straddling counter cannot be split by assuming uniform traffic.
    if (row.start < d.start || row.end > d.end) return empty("conflict");
    const key = [row.route, row.start, row.end].join(":");
    const group = groups.get(key) ?? new Map<string | null, Counter>();
    const existing = group.get(row.version);
    if (existing) {
      if (existing.requests !== row.requests || existing.withError !== row.withError) return empty("conflict");
      duplicates++;
    }
    group.set(row.version, row);
    groups.set(key, group);
  }

  const windows: Result["windows"] = [];
  for (const group of groups.values()) {
    const { route, start, end } = group.values().next().value!;
    if (windows.some(w => w.route === route && start < w.end && w.start < end)) return empty("conflict");
    const release = summarize(group.get(d.release));
    const previous = summarize(group.get(d.previous));
    let otherVersionRequests = 0;
    for (const [version, row] of group) {
      if (version !== null && version !== d.release && version !== d.previous) otherVersionRequests += row.requests;
    }
    // Exact integer cross-products preserve direction even for nearly equal rates.
    let deltaPercentagePoints = null;
    if (traffic.coverage === "complete" && release?.requests && previous?.requests) {
      const difference = release.withError * previous.requests - previous.withError * release.requests;
      deltaPercentagePoints = 100 * difference / (release.requests * previous.requests);
    }
    const unknown = group.get(null);
    windows.push({
      route, start, end, release, previous, otherVersionRequests,
      unknownVersionRequests: unknown?.requests ?? 0,
      ...(unknown && { unknownVersionWithError: unknown.withError }),
      ...(deltaPercentagePoints !== null && unknown?.requests && release && previous &&
        Math.min(release.requests, previous.requests) >= (data.minimumRequests ?? 1)
        ? { unassignedBounds: sensitivity(release, previous, unknown) } : {}),
      deltaPercentagePoints,
      ...(data.minimumRequests === undefined ? {} : {
        minimumRequests: data.minimumRequests,
        sufficientVolume: !release || !previous || traffic.coverage !== "complete" ? null :
          release.requests >= data.minimumRequests && previous.requests >= data.minimumRequests,
      }),
      assignedRate: deltaPercentagePoints === null ? "inconclusive"
        : deltaPercentagePoints > 0 ? "higher" : deltaPercentagePoints < 0 ? "lower" : "equal",
    });
  }
  windows.sort((a, b) => a.route === b.route ? a.start - b.start : a.route < b.route ? -1 : 1);
  const paired = windows.filter(w => w.deltaPercentagePoints !== null).length;
  const state = traffic.coverage === "partial" ? "partial" : !windows.length ? "no_data"
    : !paired ? "no_pair" : paired === windows.length ? "observed" : "partial";
  return { state, windows, duplicates, outsideWindow };
}
