// Operators consume validated, bounded data. They perform no collection.

/**
 * Partition a half-open period by validated, disjoint observation bins. Gaps
 * between bins remain unassessed. Inputs must use safe integer seconds,
 * positive lengths and unique zero-based row references within each kind.
 * @param {number} start
 * @param {number} period
 * @param {{from: number, to: number, kind: "missing"|"used", ref: number}[]} intervals
 */
export function intersectIntervals(start, period, intervals) {
  const parts = { missing: [], used: [], missingSeconds: 0, sampledSeconds: 0, outsideSeconds: period };
  for (const { from, to, kind, ref } of intervals) {
    const seconds = Math.min(start + period, to) - Math.max(start, from);
    if (seconds <= 0) continue;
    parts[kind].push(ref);
    parts[kind === "missing" ? "missingSeconds" : "sampledSeconds"] += seconds;
    parts.outsideSeconds -= seconds;
  }
  return parts;
}
/**
 * Accumulate a nonnegative period total once per coverage class. Pass the
 * union duration in [0, period] and a positive period in the same units.
 * Use all bigint or all safe integer amounts, including the running totals.
 * @template {number|bigint} T
 * @param {{lower:T, upper:T}} bounds
 * @param {T} amount
 * @param {number} seconds
 * @param {number} period
 */
export function accumulateBounds(bounds, amount, seconds, period) {
  if (seconds > 0) bounds.upper += amount;
  if (seconds === period) bounds.lower += amount;
}

/**
 * Group child row indices by parent row index, preserving input order.
 * Supply an identity -> index Map, bounded rows and a validated foreign key.
 * report(source, "orphan", childIndex) records each unmatched child. Callers
 * must reject duplicate identities and scope gaps before consuming groups.
 */
export function oneToMany(parentIndex, children, key, source, report) {
  const groups = new Map();
  for (const [i, row] of children.entries()) {
    const parent = parentIndex.get(row[key]);
    if (parent === undefined) {
      report(source, "orphan", i);
      continue;
    }
    if (!groups.has(parent)) groups.set(parent, []);
    groups.get(parent).push(i);
  }
  return groups;
}

/**
 * Compare adverse event rates without rounding. Callers supply nonnegative
 * integer counts (numerator <= denominator) with n * m * 100 <= MAX_SAFE_INTEGER.
 * A null numerator or empty cohort gives an unknown direction.
 */
export function compareCohortRates(before, after, numerator, denominator) {
  const n = before[denominator], m = after[denominator];
  const x = numerator(before), y = numerator(after);
  if (!n || !m || x === null || y === null) return { direction: "unknown", deltaPercentagePoints: null };
  const diff = y * n - x * m;
  return { direction: diff > 0 ? "worse" : diff < 0 ? "better" : "unchanged", deltaPercentagePoints: diff * 100 / (n * m) };
}
