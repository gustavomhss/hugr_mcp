import { z } from "zod";

const alias = z.string().min(1).max(24).regex(/^[A-Za-z0-9_-]+$/);
const time = z.int().min(0).max(4_102_444_799);
const coverage = z.enum(["complete", "partial", "unavailable", "access_denied", "timeout", "rate_limited"]);

export const description = "Does the recent p95 still rise under baseline route weights? Uses nearest-rank histogram upper bounds in ms and adjacent windows. No causal attribution.";
export const input = z.strictObject({
  service: alias.describe("Service alias"),
  start: time.describe("Inclusive baseline start in Unix seconds"),
  split: time.describe("Exclusive baseline end and inclusive recent start in Unix seconds"),
  end: time.describe("Exclusive recent end in Unix seconds"),
}).refine(q => q.start < q.split && q.split < q.end);

const bound = z.int().min(0).max(86_400_000);
const histogram = z.strictObject({
  route: alias, start: time, end: time, counts: z.array(z.int().min(0).max(1_000_000)).min(1).max(32),
}).refine(h => h.start < h.end);
export const source = z.strictObject({
  service: alias, coverage,
  upperMs: z.array(bound).min(1).max(32).describe("Shared increasing inclusive bucket upper bounds, covering every sample"),
  histograms: z.array(histogram).max(32).describe("One final noncumulative histogram per route and half-open Unix second window"),
}).refine(d => d.upperMs.every((v,i) => !i || v > d.upperMs[i-1]!) &&
  d.histograms.every(h => h.counts.length === d.upperMs.length));

const samples = z.int().min(0).max(32_000_000);
export const answer = z.strictObject({
  state: z.enum(["compared","scope_mismatch","partial","no_data","conflict","missing_pair"]),
  baselineP95Ms: bound.nullable(), recentP95Ms: bound.nullable(), reweightedP95Ms: bound.nullable(),
  routes: z.array(z.strictObject({
    route: alias, baselineSamples: samples.nullable(), recentSamples: samples.nullable(),
    baselineP95Ms: bound.nullable(), recentP95Ms: bound.nullable(),
  })).max(32),
  worsenedRoutes: z.array(alias).max(32), duplicates: z.int().min(0).max(32),
});
type Result = z.infer<typeof answer>;
type Hist = z.infer<typeof histogram>;
const sum = (h: Hist) => h.counts.reduce((a,b) => a+b, 0);

// Combine per-route CDFs using exact rational mass. Avoid floating point drift at 95%.
function p95(bounds: number[], rows: Hist[], weights: number[]): number {
  const totals = rows.map(sum);
  const denominator = totals.reduce((a,b) => a * BigInt(b), 1n);
  const scales = weights.map((w,i) => BigInt(w) * denominator / BigInt(totals[i]!));
  const mass = denominator * BigInt(weights.reduce((a,b) => a+b, 0));
  let cumulative = 0n;
  for (const [i, upper] of bounds.entries()) {
    for (const [j,h] of rows.entries()) cumulative += BigInt(h.counts[i]!) * scales[j]!;
    if (20n * cumulative >= 19n * mass) return upper;
  }
  throw Error("Invalid histogram mass");
}

export function analyze(query: z.infer<typeof input>, data: z.infer<typeof source>): Result {
  const result: Result = {state:"scope_mismatch", baselineP95Ms:null, recentP95Ms:null,
    reweightedP95Ms:null, routes:[], worsenedRoutes:[], duplicates:0};
  if (query.service !== data.service) return result;
  const before = new Map<string, Hist>(), after = new Map<string, Hist>();
  let duplicates = 0;
  for (const row of data.histograms) {
    const table = row.start === query.start && row.end === query.split ? before
      : row.start === query.split && row.end === query.end ? after : null;
    if (!table) continue;
    const prior = table.get(row.route);
    if (prior && prior.counts.some((v,i) => v !== row.counts[i])) return {...result, state:"conflict"};
    if (prior) duplicates++;
    table.set(row.route,row);
  }
  result.duplicates = duplicates;
  const routes = [...new Set([...before.keys(), ...after.keys()])].sort();
  const complete = data.coverage === "complete";
  const quantile = (h?: Hist) => complete && h && sum(h) ? p95(data.upperMs,[h],[sum(h)]) : null;
  for (const route of routes) {
    const a = before.get(route), b = after.get(route);
    const baselineP95Ms = quantile(a), recentP95Ms = quantile(b);
    result.routes.push({route, baselineSamples:a ? sum(a) : null, recentSamples:b ? sum(b) : null,
      baselineP95Ms, recentP95Ms});
    if (baselineP95Ms !== null && recentP95Ms !== null && recentP95Ms > baselineP95Ms)
      result.worsenedRoutes.push(route);
  }
  if (!complete) return {...result,state:"partial"};
  if (!routes.length) return {...result,state:"no_data"};
  if (result.routes.some(r => !r.baselineSamples || !r.recentSamples)) return {...result,state:"missing_pair"};
  const a = routes.map(r => before.get(r)!), b = routes.map(r => after.get(r)!);
  return {...result,state:"compared",baselineP95Ms:p95(data.upperMs,a,a.map(sum)),
    recentP95Ms:p95(data.upperMs,b,b.map(sum)), reweightedP95Ms:p95(data.upperMs,b,a.map(sum))};
}
