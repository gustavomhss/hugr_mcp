// The reader reports the covered release, project and completeness for each
// aggregate. A raw page length is insufficient to infer a release-wide total.
import { z } from "zod";
import { observe, type ObservationReader } from "@hugr/kernel/ports";

const slug = z.string().regex(/^[a-zA-Z0-9_-]{1,96}$/);
const version = z.string().min(1).max(200).regex(/^[a-zA-Z0-9_@+.-]+$/).refine(s => s !== "." && s !== "..");
const selection = z.strictObject({ organization: slug, version, project: slug });
const release = z.object({ version, projects: z.array(z.object({ slug })).max(100) });
const aggregate = z.object({
  organization: slug, version, project: slug, complete: z.boolean(),
  distinctIssues: z.number().int().nonnegative().max(1_000_000_000),
});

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
    observe(reader, signal, aggregate, org + "/issues/", {
      project: scope.project, query: "firstRelease:" + scope.version,
    }),
    observe(reader, signal, aggregate, path + "resolved/", { project: scope.project }),
  ]);
  function count(row: typeof created) {
    if (row.state !== "observed") return { state: row.state, count: null } as const;
    const v = row.value;
    if (v.organization !== scope.organization || v.project !== scope.project || v.version !== scope.version) {
      return { state: "scope_mismatch", count: null } as const;
    }
    return { state: v.complete ? "complete" : "partial", count: v.distinctIssues } as const;
  }
  const a = count(created), b = count(resolved);
  const delta = a.state === "complete" && b.state === "complete" ? a.count - b.count : null;
  return { state: delta === null ? "incomplete" : "compared", created: a, resolved: b, delta } as const;
}
