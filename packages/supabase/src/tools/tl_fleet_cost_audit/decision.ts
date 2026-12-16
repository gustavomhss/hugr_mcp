import { z } from "zod";

const alias = z.string().min(1).max(32).regex(/^[A-Za-z0-9_-]+$/);
const time = z.number().int().min(0).max(4_102_444_799);
const coverage = z.enum(["complete", "partial", "unavailable"]);

export const description = "Which projects and charge categories increased most across adjacent equal periods, and which projects exceeded budget? Gross minor units only. Unassigned entries stay separate.";
export const input = z.strictObject({ account: alias.describe("Authorized billing account alias") });
const minor = z.number().int().min(0).max(1_000_000_000_000);
const currency = z.string().length(3).regex(/^[A-Z]{3}$/);
const period = z.strictObject({ start: time, end: time, currency, coverage });
const line = z.strictObject({ id: alias, category: alias, project: alias.nullable(), minor });
const statement = period.extend({ rows: z.array(line).max(24) });
export const source = z.strictObject({
  account: alias, before: statement, after: statement,
  budgets: period.extend({ rows: z.array(z.strictObject({ project: alias, minor })).max(24) }),
}).describe("Single-account gross charges with globally unique line IDs and current project budgets. Periods are [start,end) in Unix seconds.")
  .refine(s => [s.before, s.after, s.budgets].every(p => p.start < p.end &&
    (p.coverage !== "unavailable" || !p.rows.length)), "Invalid statement period or coverage");

const total = z.number().int().min(0).max(24_000_000_000_000);
const delta = z.int().min(-24_000_000_000_000).max(24_000_000_000_000);
const change = z.strictObject({
  project: alias, beforeMinor: total.nullable(), afterMinor: total.nullable(),
  deltaMinor: delta.nullable(),
});
const reversal = z.strictObject({
  categoryRows: z.array(z.int().min(0).max(47)).max(24),
  residualOverMinor: total, minimumCategories: z.int().min(0).max(24).nullable(),
});
export const answer = z.strictObject({
  decision: z.enum(["compared", "partial", "empty", "unknown"]),
  issue: z.enum(["scope", "currency", "period", "line_conflict", "budget_conflict", "coverage"]).nullable(),
  currency: currency.nullable(), duplicateLines: z.number().int().min(0).max(48),
  unassignedBeforeMinor: total.nullable(), unassignedAfterMinor: total.nullable(),
  reconciliation: z.strictObject({
    totalDeltaMinor: delta, assignedDeltaMinor: delta, unassignedDeltaMinor: delta,
    unassignedCategories: z.array(z.strictObject({
      category: alias, beforeMinor: total, afterMinor: total, deltaMinor: delta,
    })).max(48),
  }).nullable(),
  projects: z.array(change.extend({ budgetMinor: minor.nullable(), overMinor: total.nullable() })).max(72),
  categories: z.array(change.extend({ category: alias })).max(48),
  growthReview: reversal.extend({ assignedIncreasesMinor: total, assignedDecreasesMinor: total }).nullable().optional(),
  budgetScenarios: z.array(reversal.extend({ project: alias })).max(24).nullable().optional(),
});
type Answer = z.infer<typeof answer>;
type Line = z.infer<typeof line>;

export function analyze(query: z.infer<typeof input>, data: z.infer<typeof source>): Answer {
  const q = input.parse(query);
  const { account, before, after, budgets } = source.parse(data);
  const stop = (issue: Answer["issue"]): Answer => ({
    decision: "unknown", issue, currency: null, duplicateLines: 0,
    reconciliation: null, unassignedBeforeMinor: null, unassignedAfterMinor: null, projects: [], categories: [],
  });
  if (account !== q.account) return stop("scope");
  if (before.currency !== after.currency || after.currency !== budgets.currency) return stop("currency");
  if (before.end !== after.start || before.end - before.start !== after.end - after.start ||
    budgets.start !== after.start || budgets.end !== after.end) return stop("period");
  const limits = new Map<string, number>();
  for (const r of budgets.rows) {
    if (limits.has(r.project) && limits.get(r.project) !== r.minor) return stop("budget_conflict");
    limits.set(r.project, r.minor);
  }
  const seen = new Map<string, Line>();
  const prior: Line[] = [], current: Line[] = [];
  let duplicateLines = 0;
  for (const statement of [before, after]) {
    const lines = statement === before ? prior : current;
    for (const r of statement.rows) {
      const old = seen.get(r.id);
      if (old) {
        if (!lines.includes(old) || old.project !== r.project || old.category !== r.category ||
          old.minor !== r.minor) return stop("line_conflict");
        duplicateLines++;
      } else {
        lines.push(r);
        seen.set(r.id, r);
      }
    }
  }
  const all = [...prior, ...current];
  const projects = new Set(limits.keys());
  for (const r of all) if (r.project !== null) projects.add(r.project);
  function sum(lines: Line[], project: string | null, category?: string) {
    return lines.reduce((n, r) => r.project === project && (!category || r.category === category) ? n + r.minor : n, 0);
  }
  const comparable = before.coverage === "complete" && after.coverage === "complete";
  function compare(project: string, category?: string) {
    const a = sum(prior, project, category), b = sum(current, project, category);
    return { project, beforeMinor: before.coverage === "complete" ? a : null,
      afterMinor: after.coverage === "complete" ? b : null, deltaMinor: comparable ? b - a : null };
  }
  const ranked = [...projects].sort().map(project => {
    const row = compare(project);
    const budgetMinor = limits.get(project) ?? null;
    const overMinor = budgetMinor === null || row.afterMinor === null ? null : Math.max(0, row.afterMinor - budgetMinor);
    return { ...row, budgetMinor, overMinor };
  });
  const categories = ranked.flatMap(({ project }) =>
    [...new Set(all.filter(r => r.project === project).map(r => r.category))].sort()
      .map(category => ({ ...compare(project, category), category })));
  const descending = (a: z.infer<typeof change>, b: z.infer<typeof change>) => (b.deltaMinor ?? 0) - (a.deltaMinor ?? 0);
  const gross = (rows: Line[]) => rows.reduce((n, r) => n + r.minor, 0);
  const unassignedDeltaMinor = sum(current, null) - sum(prior, null);
  const reconciliation = comparable ? {
    totalDeltaMinor: gross(current) - gross(prior),
    assignedDeltaMinor: gross(current.filter(r => r.project !== null)) - gross(prior.filter(r => r.project !== null)),
    unassignedDeltaMinor,
    unassignedCategories: [...new Set(all.filter(r => r.project === null).map(r => r.category))]
      .sort().map(category => {
        const beforeMinor = sum(prior, null, category), afterMinor = sum(current, null, category);
        return { category, beforeMinor, afterMinor, deltaMinor: afterMinor - beforeMinor };
      }).sort((a, b) => b.deltaMinor - a.deltaMinor),
  } : null;
  const complete = comparable && budgets.coverage === "complete";
  categories.sort(descending);
  ranked.sort(descending);
  // Keep reductions and unassigned charges fixed. Largest increases first give a
  // minimum-cardinality witness, with ties resolved by category alias.
  function reverseIncreases(overMinor: number, project?: string) {
    let residualOverMinor = overMinor;
    const categoryRows: number[] = [];
    for (const [index, row] of categories.entries()) {
      if (!residualOverMinor) break;
      if (project !== undefined && row.project !== project) continue;
      if (row.deltaMinor === null || row.deltaMinor <= 0) continue;
      categoryRows.push(index);
      residualOverMinor = Math.max(0, residualOverMinor - row.deltaMinor);
    }
    return { categoryRows, residualOverMinor, minimumCategories: residualOverMinor ? null : categoryRows.length };
  }
  const growthReview = reconciliation ? {
    ...reverseIncreases(Math.max(0, reconciliation.totalDeltaMinor)),
    assignedIncreasesMinor: categories.reduce((n, r) => n + Math.max(0, r.deltaMinor!), 0),
    assignedDecreasesMinor: categories.reduce((n, r) => n + Math.max(0, -r.deltaMinor!), 0),
  } : null;
  const budgetScenarios = complete ? ranked.flatMap(({ project, overMinor }) =>
    overMinor ? [{ project, ...reverseIncreases(overMinor, project) }] : []) : null;
  return answer.parse({
    decision: !complete ? "partial" : all.length ? "compared" : "empty", issue: complete ? null : "coverage",
    currency: after.currency, duplicateLines, reconciliation,
    unassignedBeforeMinor: before.coverage === "complete" ? sum(prior, null) : null,
    unassignedAfterMinor: after.coverage === "complete" ? sum(current, null) : null,
    projects: ranked, categories, growthReview, budgetScenarios,
  });
}
