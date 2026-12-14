import {createHash} from "node:crypto";
import {need,exact,semantics,windowOf} from "./composer.mjs";
export const MAX_ROWS = 128;
export const MAX_BYTES = 1048576;
export const TIMEOUT = 10000;
export const MAX_PAGES = 4;
const alias = x => typeof x === "string" && /^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,95}$/.test(x);
const count = x => Number.isSafeInteger(x) && x >= 0 && x <= 1000000000;
const rowKeys = ["id","scope","cohort","at","numerator","denominator"];
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==="object"?
  Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
export const digest = v => createHash("sha256").update(JSON.stringify(canonical(v))).digest("hex");
export function validateOptions(o) {
  exact(o,["source","semantic","before","after","cohorts","coverage"]);
  semantics(o.semantic);
  need(o.semantic.capability === "work.completed.v1" && o.semantic.unit === "count" &&
    o.semantic.grain === "cohort_record" && o.semantic.timeBasis === "completed_at_utc" &&
    o.semantic.aggregation === "sum_disjoint_records" && o.semantic.currency === null,
    "unsupported_metric");
  need(alias(o.source) && Array.isArray(o.cohorts) && o.cohorts.length >= 1 &&
    o.cohorts.length <= 16 && o.cohorts.every(alias) &&
    new Set(o.cohorts).size === o.cohorts.length && ["complete","partial"].includes(o.coverage));
  windowOf(o.before); windowOf(o.after);
  need(o.before[1] === o.after[0] &&
    o.before[1]-o.before[0] === o.after[1]-o.after[0],"window_mismatch");
  return o;
}
export function normalize(raw, o) {
  exact(raw,rowKeys);
  const numeric = x => typeof x === "bigint" ? Number(x) : typeof x === "string" && /^(0|[1-9]\d{0,15})$/.test(x) ? Number(x) : x;
  const r = {id:raw.id,scope:raw.scope,cohort:raw.cohort,at:numeric(raw.at),
    numerator:numeric(raw.numerator),denominator:numeric(raw.denominator)};
  need(alias(r.id) && alias(r.cohort) && Number.isSafeInteger(r.at) &&
    count(r.numerator) && (r.denominator === null ||
      (count(r.denominator) && r.numerator <= r.denominator)),"malformed_row");
  need(r.scope === o.semantic.scope && o.cohorts.includes(r.cohort) &&
    r.at >= o.before[0] && r.at < o.after[1],"scope_mismatch");
  return r;
}
export function analyze(options,raw,truncated=false) {
  const o = validateOptions(options);
  need(Array.isArray(raw) && raw.length <= MAX_ROWS+1,"row_limit");
  truncated = truncated || raw.length > MAX_ROWS;
  const rows = raw.slice(0,MAX_ROWS).map(r => normalize(r,o));
  const unique = new Set(), duplicates = new Set();
  for (const r of rows) {
    if (unique.has(r.id)) duplicates.add(r.id);
    unique.add(r.id);
  }
  const good = rows.filter(r => !duplicates.has(r.id));
  const gaps = new Set();
  if (truncated || raw.length > MAX_ROWS) gaps.add("truncated");
  if (duplicates.size) gaps.add("duplicate_key");
  if (o.coverage !== "complete") gaps.add("source_partial");
  function summarize(window) {
    const cohorts = [...o.cohorts].sort().map(cohort => {
      const rs = good.filter(r => r.cohort === cohort && r.at >= window[0] && r.at < window[1]);
      if (!rs.length) gaps.add("missing_cohort");
      const numerator = rs.length ? rs.reduce((n,r)=>n+r.numerator,0) : null;
      const denominator = rs.length && rs.every(r=>r.denominator !== null)
        ? rs.reduce((n,r)=>n+r.denominator,0) : null;
      if (denominator === null) gaps.add("missing_denominator");
      if (denominator === 0) gaps.add("zero_denominator");
      return {cohort,records:rs.length,numerator,denominator,
        rate:denominator > 0 ? numerator/denominator : null};
    });
    const numerator = cohorts.every(c=>c.numerator !== null)
      ? cohorts.reduce((n,c)=>n+c.numerator,0) : null;
    const denominator = cohorts.every(c=>c.denominator !== null)
      ? cohorts.reduce((n,c)=>n+c.denominator,0) : null;
    return {window:[...window],cohorts,numerator,denominator,
      rate:denominator > 0 && numerator !== null ? numerator/denominator : null};
  }
  const before=summarize(o.before), after=summarize(o.after);
  const complete = !["truncated","duplicate_key","source_partial","missing_cohort"].some(x=>gaps.has(x));
  const comparable = complete && before.rate !== null && after.rate !== null &&
    before.cohorts.every(c=>c.rate !== null) && after.cohorts.every(c=>c.rate !== null);
  const fixed = comparable ? before.cohorts.reduce((n,c,i)=>
    n+c.denominator/before.denominator*after.cohorts[i].rate,0) : null;
  const rawDelta = comparable ? after.rate-before.rate : null;
  const withinDelta = comparable ? fixed-before.rate : null;
  const mixDelta = comparable ? after.rate-fixed : null;
  const volumeDelta = comparable ? (after.denominator-before.denominator)*before.rate : null;
  const countDelta = complete ? after.numerator-before.numerator : null;
  const rowDigest = digest(rows.slice().sort((a,b)=>JSON.stringify(a)<JSON.stringify(b)?-1:
    JSON.stringify(a)>JSON.stringify(b)?1:0));
  const evidence = digest({source:o.source,semantic:o.semantic,before:o.before,after:o.after,
    cohorts:[...o.cohorts].sort(),coverage:o.coverage,truncated, rowDigest});
  const observations = Object.fromEntries([["before",before],["after",after]].map(([key,w])=>
    [key,{window:w.window,value:complete?w.numerator:null,
      coverage:complete?"complete":raw.length?"partial":"absent",evidence:[evidence]}]));
  const result = {source:o.source,semantic:o.semantic,before,after,observations,
    comparison:{status:comparable?"comparable":"inconclusive",countDelta,rawDelta,
      fixedMixAfterRate:fixed,withinDelta,mixDelta,volumeDelta,
      rateRelatedCountDelta:comparable?countDelta-volumeDelta:null},
    rowsRead:rows.length,duplicateKeys:duplicates.size,gaps:[...gaps].sort(),evidence};
  need(Buffer.byteLength(JSON.stringify(result)) <= 18000,"response_too_large");
  return result;
}
