import { z } from "zod";

const alias = z.string().min(1).max(24).regex(/^[A-Za-z0-9_-]+$/);
const time = z.int().min(0).max(4_102_444_799);
const coverage = z.enum(["complete", "partial", "unavailable", "access_denied", "timeout", "rate_limited"]);

export const description = "Does the recent p95 still rise under baseline route weights? Models individual and joint route restorations using exact samples or histogram ceilings. No causal attribution.";
export const input = z.strictObject({
  service: alias.describe("Service alias"),
  start: time.describe("Inclusive baseline start in Unix seconds"),
  split: time.describe("Exclusive baseline end and inclusive recent start in Unix seconds"),
  end: time.describe("Exclusive recent end in Unix seconds"),
}).refine(q => q.start < q.split && q.split < q.end);

const bound = z.int().min(0).max(86_400_000);
const duration = z.number().min(0).max(86_400_000);
const range = z.strictObject({aboveMs:bound.nullable(),throughMs:bound});
const histogram = z.strictObject({
  durationsMs:z.array(duration).max(800).optional(),
  route: alias, start: time, end: time, counts: z.array(z.int().min(0).max(1_000_000)).min(1).max(32),
}).refine(h => h.start < h.end);
export const source = z.strictObject({
  service: alias, coverage,
  upperMs: z.array(bound).min(1).max(32).describe("Shared increasing inclusive bucket upper bounds, covering every sample"),
  histograms: z.array(histogram).max(32).describe("One final noncumulative histogram per route and half-open Unix second window"),
}).refine(d => d.upperMs.every((v,i) => !i || v > d.upperMs[i-1]!) &&
  d.histograms.every(h => h.counts.length === d.upperMs.length))
  .refine(({histograms,upperMs})=>{
    if (!histograms.some(h=>h.durationsMs)) return true;
    if (histograms.reduce((n,h)=>n+(h.durationsMs?.length ?? 0),0)>1600) return false;
    return histograms.every(h=>{
      if (!h.durationsMs) return false;
      const counts=upperMs.map(()=>0);
      for (const ms of h.durationsMs) {
        const i=upperMs.findIndex(upper=>ms<=upper);
        if (i<0) return false;
        counts[i]=counts[i]!+1;
      }
      return counts.every((n,i)=>n===h.counts[i]);
    });
  });

const samples = z.int().min(0).max(32_000_000);
export const answer = z.strictObject({
  state: z.enum(["compared","scope_mismatch","partial","no_data","conflict","missing_pair"]),
  baselineP95Ms: bound.nullable(), recentP95Ms: bound.nullable(), reweightedP95Ms: bound.nullable(),
  histogramRanges:z.strictObject({baseline:range,recent:range,reweighted:range}).optional(),
  exact:z.strictObject({baselineP95Ms:duration,recentP95Ms:duration,reweightedP95Ms:duration,
    deltaMs:z.number().min(-86_400_000).max(86_400_000),worsenedRoutes:z.array(alias).max(32)}).optional(),
  routes: z.array(z.strictObject({
    baselineRange:range.nullable(),recentRange:range.nullable(),
    exact:z.strictObject({baselineP95Ms:duration.nullable(),recentP95Ms:duration.nullable()}).optional(),
    route: alias, baselineSamples: samples.nullable(), recentSamples: samples.nullable(),
    baselineP95Ms: bound.nullable(), recentP95Ms: bound.nullable(),
  })).max(32),
  routeScenarios: z.array(z.strictObject({
    route: alias, baselineSamples: samples.positive(), recentSamples: samples.positive(),
    modeledP95Ms: duration, histogramRange: range.optional(),
  })).min(1).max(16).optional().describe("One baseline distribution restored at a time, holding route weights fixed. Histogram values are bucket ceilings. Effects cannot be added."),
  jointRecovery: z.strictObject({
    targetMs: duration, basis: z.enum(["samples", "bucket_ceiling"]),
    minimumRoutes: z.int().min(2).max(16), minimalSetCount: z.int().min(1).max(12870),
    exampleRoutes: z.array(alias).min(2).max(16), commonRoutes: z.array(alias).max(16),
    modeledP95Ms: duration,
  }).optional().describe("Fewest simultaneous baseline restorations reaching the original p95 or bucket ceiling, when no single restoration works. Common routes occur in every smallest set."),
  addedRoutes: z.array(z.strictObject({route:alias, recentSamples:samples.positive()})).min(1).max(32).optional(),
  worsenedRoutes: z.array(alias).max(32), duplicates: z.int().min(0).max(32),
});
type Result = z.infer<typeof answer>;
type Hist = z.infer<typeof histogram>;
const sum = (h: Hist) => h.counts.reduce((a,b) => a+b, 0);

// Combine per-route CDFs using exact rational mass. Avoid floating point drift at 95%.
function p95(bounds: number[] | null, rows: Hist[], weights: number[]): number {
  const totals = rows.map(sum);
  const denominator = totals.reduce((a,b) => a * BigInt(b), 1n);
  const scales = weights.map((w,i) => BigInt(w) * denominator / BigInt(totals[i]!));
  const mass = denominator * BigInt(weights.reduce((a,b) => a+b, 0));
  let cumulative = 0n;
  if (!bounds) {
    const samples=rows.flatMap((h,i)=>h.durationsMs!.map(ms=>({ms,scale:scales[i]!})));
    samples.sort((a,b)=>a.ms-b.ms);
    for (const sample of samples) {
      cumulative+=sample.scale;
      if (20n*cumulative>=19n*mass) return sample.ms;
    }
    throw Error("Invalid sample mass");
  }
  for (const [i, upper] of bounds.entries()) {
    for (const [j,h] of rows.entries()) cumulative += BigInt(h.counts[i]!) * scales[j]!;
    if (20n * cumulative >= 19n * mass) return upper;
  }
  throw Error("Invalid histogram mass");
}

// A p95 at or below target requires 95% of fixed traffic mass at or below
// target. Sum changes to that mass, never changes to quantiles. Exact integer
// arithmetic handles the inclusive boundary even for unequal sample counts.
function jointRecovery(original: Hist[], paired: Hist[], weights: number[], bounds: number[] | null,
  targetMs: number): NonNullable<Result["jointRecovery"]> {
  const through = (h: Hist) => bounds
    ? h.counts.reduce((n, count, i) => n + (bounds[i]! <= targetMs ? count : 0), 0)
    : h.durationsMs!.filter(ms => ms <= targetMs).length;
  const totals = paired.map(sum);
  const scale = totals.reduce((n, total) => n * BigInt(total), 1n);
  let gap = 19n * scale * BigInt(weights.reduce((a, b) => a + b, 0));
  const gains = paired.map((h, i) => {
    const mass = 20n * BigInt(through(h)) * BigInt(weights[i]!) * scale / BigInt(totals[i]!);
    gap -= mass;
    return 20n * BigInt(through(original[i]!)) * scale - mass;
  });
  // At most 16 pairs. Track a witness and intersection instead of emitting
  // thousands of equally small alternatives. Nonpositive gains cannot help.
  let best = original.length + 1, count = 0, witness = 0, common = 0;
  function visit(i: number, remaining: bigint, size: number, mask: number) {
    if (remaining <= 0n) {
      if (size < best) {
        best = size;
        count = 0;
        witness = common = mask;
      }
      count++;
      common &= mask;
      return;
    }
    if (size >= best || i === gains.length) return;
    if (gains[i]! > 0n) visit(i + 1, remaining - gains[i]!, size + 1, mask | (1 << i));
    visit(i + 1, remaining, size, mask);
  }
  visit(0, gap, 0, 0);
  const aliases = (mask: number) => original.filter((_, i) => mask & (1 << i)).map(h => h.route);
  const restored = paired.map((h, i) => witness & (1 << i) ? original[i]! : h);
  return {
    targetMs, basis: bounds ? "bucket_ceiling" : "samples", minimumRoutes: best, minimalSetCount: count,
    exampleRoutes: aliases(witness), commonRoutes: aliases(common), modeledP95Ms: p95(bounds, restored, weights),
  };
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
    if (prior?.durationsMs && row.durationsMs) {
      const a=[...prior.durationsMs].sort((x,y)=>x-y), b=[...row.durationsMs].sort((x,y)=>x-y);
      if (a.some((v,i)=>v!==b[i])) return {...result,state:"conflict"};
    }
    if (prior) duplicates++;
    table.set(row.route,row);
  }
  result.duplicates = duplicates;
  const routes = [...new Set([...before.keys(), ...after.keys()])].sort();
  const complete = data.coverage === "complete";
  const raw=complete && data.histograms.some(h=>h.durationsMs);
  const interval=(throughMs:number)=>({throughMs,aboveMs:data.upperMs[data.upperMs.indexOf(throughMs)-1] ?? null});
  const quantile = (h?: Hist, exact=false) => complete && h && sum(h) ? p95(exact ? null : data.upperMs,[h],[sum(h)]) : null;
  for (const route of routes) {
    const a = before.get(route), b = after.get(route);
    const baselineP95Ms = quantile(a), recentP95Ms = quantile(b);
    result.routes.push({route, baselineSamples:a ? sum(a) : null, recentSamples:b ? sum(b) : null,
      baselineP95Ms, recentP95Ms,
      baselineRange:baselineP95Ms===null ? null : interval(baselineP95Ms),
      recentRange:recentP95Ms===null ? null : interval(recentP95Ms),
      ...(raw && {exact:{baselineP95Ms:quantile(a,true),recentP95Ms:quantile(b,true)}})});
    if (baselineP95Ms !== null && recentP95Ms !== null && recentP95Ms > baselineP95Ms)
      result.worsenedRoutes.push(route);
  }
  if (!complete) return {...result,state:"partial"};
  if (!routes.length) return {...result,state:"no_data"};
  // A complete sampled table can omit routes with no traffic. Every positive
  // baseline weight needs a recent distribution, even for a very small route.
  const baseline = result.routes.filter(r => r.baselineSamples);
  if (!baseline.length || baseline.some(r => !r.recentSamples)) return {...result,state:"missing_pair"};
  const recent = result.routes.filter(r => r.recentSamples);
  const added = recent.filter(r => !r.baselineSamples);
  if (added.length) result.addedRoutes = added.map(r => ({route:r.route, recentSamples:r.recentSamples!}));
  const original = baseline.map(r => before.get(r.route)!);
  const paired = baseline.map(r => after.get(r.route)!);
  const allRecent = recent.map(r => after.get(r.route)!);
  const weights = original.map(sum);
  const compare=(bounds:number[] | null)=>({baselineP95Ms:p95(bounds,original,weights),
    recentP95Ms:p95(bounds,allRecent,allRecent.map(sum)),reweightedP95Ms:p95(bounds,paired,weights)});
  if (raw) {
    const exact=compare(null);
    result.exact={...exact,deltaMs:exact.reweightedP95Ms-exact.baselineP95Ms,
      worsenedRoutes:baseline.filter(r=>r.exact!.recentP95Ms!>r.exact!.baselineP95Ms!).map(r=>r.route)};
  }
  const histogram=compare(data.upperMs);
  const measured = result.exact ?? histogram;
  if (measured.reweightedP95Ms > measured.baselineP95Ms) {
    // A route can move the aggregate quantile even when its own p95 is unchanged.
    // Recompute the whole CDF for every positive-weight pair, including ties.
    result.routeScenarios = original.map((h, i) => {
      const restored = paired.slice();
      restored[i] = h;
      const modeledP95Ms = p95(raw ? null : data.upperMs, restored, weights);
      return { route: h.route, baselineSamples: weights[i]!, recentSamples: sum(paired[i]!),
        modeledP95Ms, ...(!raw && { histogramRange: interval(modeledP95Ms) }) };
    }).sort((a, b) => a.modeledP95Ms - b.modeledP95Ms ||
      (a.route < b.route ? -1 : a.route > b.route ? 1 : 0));
    if (result.routeScenarios[0]!.modeledP95Ms > measured.baselineP95Ms) {
      result.jointRecovery = jointRecovery(original, paired, weights, raw ? null : data.upperMs, measured.baselineP95Ms);
    }
  }
  return {...result,state:"compared",...histogram,histogramRanges:{baseline:interval(histogram.baselineP95Ms),
    recent:interval(histogram.recentP95Ms),reweighted:interval(histogram.reweightedP95Ms)}};
}
