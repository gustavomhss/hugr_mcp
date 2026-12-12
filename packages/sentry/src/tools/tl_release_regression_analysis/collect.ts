// The reader reports the covered release, project and completeness for each
// aggregate. A raw page length is insufficient to infer a release-wide total.
import { z } from "zod";
import { observe, type ObservationReader } from "@hugr/kernel/ports";

const slug = z.string().regex(/^[a-zA-Z0-9_-]{1,96}$/);
const version = z.string().min(1).max(200).regex(/^[a-zA-Z0-9_@+.-]+$/).refine(s => s !== "." && s !== "..");
export const selection = z.strictObject({ organization: slug, version, project: slug });
const release = z.object({ version, projects: z.array(z.object({ slug })).max(100) });
const aggregate = z.object({
  organization: slug, version, project: slug, complete: z.boolean(),
  distinctIssues: z.number().int().nonnegative().max(1_000_000_000),
});

// Normalized pages are scoped by the host. A terminal cursor and an explicit
// completion flag are both required. A partial count is a lower bound only.
const page = selection.extend({
  issues: z.array(z.strictObject({ id: slug, project: slug })).max(100),
  next: z.string().min(1).max(512).nullable(), complete: z.boolean(),
});
const batch = z.union([page, aggregate.strict()]);

async function collectIssues(
  reader: ObservationReader, signal: AbortSignal, scope: z.infer<typeof selection>,
  path: string, query: Record<string, string>,
) {
  const ids = new Set<string>(), cursors = new Set<string>();
  const partial = (reason: string) => ({ state: "partial", count: ids.size, reason } as const);
  let cursor: string | undefined;
  for (let n = 0; n < 4; n++) {
    const r = await observe(reader, signal, batch, path, cursor ? { ...query, cursor } : query);
    if (r.state !== "observed") return n ? partial(r.state) : { state: r.state, count: null } as const;
    const v = r.value;
    if (v.organization !== scope.organization || v.project !== scope.project || v.version !== scope.version) {
      return { state: "scope_mismatch", count: null } as const;
    }
    if ("distinctIssues" in v) {
      if (n) return partial("representation_changed");
      return { state: v.complete ? "complete" : "partial", count: v.distinctIssues } as const;
    }
    if (v.issues.some(row => row.project !== scope.project)) return { state: "scope_mismatch", count: null } as const;
    for (const issue of v.issues) ids.add(issue.id);
    if (v.next === null) {
      return v.complete ? { state: "complete", count: ids.size } as const : partial("coverage_unknown");
    }
    if (v.complete || !v.issues.length || cursors.has(v.next)) return partial("pagination_mismatch");
    cursor = v.next;
    cursors.add(cursor);
  }
  return partial("page_limit");
}

export async function inspectRelease(reader: ObservationReader, raw: unknown, signal: AbortSignal) {
  const scope = selection.parse(raw);
  const org = "/organizations/" + scope.organization;
  const path = org + "/releases/" + encodeURIComponent(scope.version) + "/";
  const r = await observe(reader, signal, release, path);
  if (r.state !== "observed") {
    return { state: r.state === "not_found" ? "no_data" : r.state, source: "release" } as const;
  }
  if (r.value.version !== scope.version || !r.value.projects.some(p => p.slug === scope.project)) {
    return { state: "scope_mismatch", source: "release" } as const;
  }

  const [created, resolved] = await Promise.all([
    collectIssues(reader, signal, scope, org + "/issues/", {
      project: scope.project, query: "firstRelease:" + scope.version,
    }),
    collectIssues(reader, signal, scope, path + "resolved/", { project: scope.project }),
  ]);
  const delta = created.state === "complete" && resolved.state === "complete"
    ? created.count - resolved.count : null;
  return { state: delta === null ? "incomplete" : "compared", created, resolved, delta } as const;
}
