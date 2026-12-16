// The consumers get a tool, the declared scope and the observation clock only.
export async function stripe(call, scope, now) {
  const list = status => call({ price: scope.price, status, limit: 100 });
  let rows = await list("all");
  if (rows === "Failed to list subscriptions") return { decision: "withhold", reason: "list failed" };
  // A full page could hide records. Try all statuses in the declared universe.
  if (rows.length === 100) {
    rows = [];
    for (const status of ["active", "canceled", "incomplete_expired"]) {
      const part = await list(status);
      if (!Array.isArray(part) || part.length === 100) return { decision: "withhold", reason: "partition incomplete" };
      rows.push(...part);
    }
  }
  if (new Set(rows.map(r => r.id)).size !== rows.length) return { decision: "withhold", reason: "duplicate" };
  const { duration, minimumPopulation, thresholdBps } = scope.rolling;
  function opening(at) {
    const members = rows.filter(r => r.start_date <= at && (r.ended_at === null || r.ended_at >= at));
    const cancellations = members.filter(r => r.status === "canceled" && r.ended_at < at + duration);
    return { members, cancellations, counts: [members.length, cancellations.length] };
  }
  const a = opening(now - 2 * duration);
  const b = opening(now - duration);
  const counts = { baseline: a.counts, recent: b.counts };
  if (Math.min(a.members.length, b.members.length) < minimumPopulation)
    return { decision: "too_small", ...counts, needed: null, robust: null };
  // Exhaust the feasible counts, keeping both denominators fixed.
  const qualifies = n => n * 10000 * a.members.length >=
    (a.cancellations.length * 10000 + thresholdBps * a.members.length) * b.members.length;
  const needed = Array.from({ length: b.members.length + 1 }, (_, i) => i).find(qualifies) ?? null;
  const robust = qualifies(b.cancellations.filter(r => a.members.includes(r)).length);
  return { decision: qualifies(b.cancellations.length) ? "threshold_met" : "below_threshold",
    ...counts, needed, robust };
}

export async function hugr(call) {
  const { findings: { answer: a } } = await call({});
  const pair = row => [row.population, row.cancellations];
  return { decision: a.decision, baseline: pair(a.baseline), recent: pair(a.recent),
    needed: a.sensitivity?.recentNeeded ?? null,
    robust: a.sensitivity?.stillMetWithoutRecentOnlyCancellations ?? null };
}
