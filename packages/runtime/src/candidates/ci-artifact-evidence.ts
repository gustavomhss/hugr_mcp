import { createHash } from "node:crypto";
import { isAbsolute } from "node:path";
import { z } from "zod";
import { readBounded } from "./bounded-local-evidence.js";
import { defineObservationTool } from "../observation-tool.js";

export const CI_ARTIFACT_NAME = "github_actions_selected_artifact_evidence";
const id = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
const count = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const sha = z.string().regex(/^[a-f0-9]{40}$/);
const digest = z.string().regex(/^sha256:[a-f0-9]{64}$/);
const scope = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/);
const branch = z.string().min(1).max(255);
const receipt = z.strictObject({
  version: z.literal(1), repositoryId: id, workflowId: id, runId: id, runAttempt: id,
  headSha: sha, branch, artifactId: id, archiveDigest: digest,
});
const run = z.object({
  id, workflow_id: id, run_attempt: id, head_sha: sha, head_branch: branch,
  event: z.string().min(1).max(64), status: z.string().min(1).max(64),
  conclusion: z.string().min(1).max(64).nullable(),
  repository: z.object({ id }), head_repository: z.object({ id }).nullable(),
});
const artifactIdentity = z.object({
  id, repository_id: id, head_repository_id: id, head_sha: sha, head_branch: branch,
});
const item = z.object({
  id, size_in_bytes: count, expired: z.boolean(),
  digest: digest.nullish(), workflow_run: artifactIdentity.nullish(),
});
const page = z.object({ total_count: count, artifacts: z.array(z.object({ id }).loose()).max(100) });
const sourceState = z.enum(["observed", "unavailable", "invalid", "too_large"]);
const runState = z.enum(["unknown", "scope_mismatch", "not_completed", "not_success", "attempt_unverified", "first_push_success"]);
const artifactState = z.enum(["unknown", "identity_mismatch", "identity_unavailable", "not_listed", "partial_page", "digest_unavailable", "digest_mismatch", "digest_match"]);
const archiveState = z.enum(["unknown", "digest_mismatch", "size_mismatch", "digest_match"]);
const resultSchema = z.strictObject({
  scopeAlias: scope,
  receiptSource: sourceState,
  runSource: sourceState,
  artifactListSource: sourceState,
  archiveSource: sourceState,
  expected: receipt.nullable(),
  run: z.strictObject({
    id, workflowId: id, attempt: id, headSha: sha, repositoryId: id, headRepositoryId: id.nullable(),
    status: z.enum(["completed", "other"]), conclusion: z.enum(["success", "other", "unknown"]),
    push: z.boolean(), branchMatches: z.boolean().nullable(),
  }).nullable(),
  runRelation: runState,
  list: z.strictObject({ total: count, listed: count, complete: z.boolean() }).nullable(),
  artifact: z.strictObject({
    id, bytes: count, expired: z.boolean(), digest: digest.nullable(),
    runId: id.nullable(), repositoryId: id.nullable(), headRepositoryId: id.nullable(),
    headSha: sha.nullable(), branchMatches: z.boolean().nullable(),
  }).nullable(),
  artifactRelation: artifactState,
  archive: z.strictObject({ bytes: count, digest }).nullable(),
  archiveRelation: archiveState,
  verdict: z.enum(["consistent_first_attempt_archive", "inconsistent_evidence", "not_established"]),
  scopeProvenance: z.literal("host_asserted_not_verified"),
  deploymentOutcome: z.literal("not_established"),
  requiredChecks: z.literal("not_verified"),
});
type Result = z.infer<typeof resultSchema>;
type Read<T> = { state: z.infer<typeof sourceState>; value: T | null };
export type ArtifactEvidenceConfig = { scopeAlias: string; receiptPath: string; runPath: string; artifactListPath: string; archivePath: string };
async function readJson<T>(path: string, schema: z.ZodType<T>, signal: AbortSignal): Promise<Read<T>> {
  const r = await readBounded(path, signal);
  if (r.state !== "observed") return { state: r.state, value: null };
  try {
    const value = schema.safeParse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(r.bytes)));
    return value.success ? { state: "observed", value: value.data } : { state: "invalid", value: null };
  } catch { return { state: "invalid", value: null }; }
}

export function createCiArtifactEvidenceTool(config: ArtifactEvidenceConfig) {
  const scopeAlias = scope.parse(config.scopeAlias);
  const paths = [config.receiptPath, config.runPath, config.artifactListPath, config.archivePath];
  if (paths.some(p => typeof p !== "string" || !isAbsolute(p))) throw Error("invalid artifact evidence configuration");
  const [receiptPath, runPath, artifactListPath, archivePath] = paths as [string, string, string, string];
  return defineObservationTool({
    id: "github-actions/edge_bundle_no_green_artifact", name: CI_ARTIFACT_NAME,
    description: "Compare a host-selected GitHub Actions archive with one run and artifact-list response. Does not prove deployment, required checks, or that no other green run exists.",
    input: z.strictObject({}), findings: resultSchema,
    async run(_input, signal): Promise<Result> {
      const a = await readJson(receiptPath, receipt, signal);
      const b = await readJson(runPath, run, signal);
      const c = await readJson(artifactListPath, page, signal);
      const d = await readBounded(archivePath, signal);
      signal.throwIfAborted();
      const expected = a.value, observed = b.value, listed = c.value;
      const observedRun: Result["run"] = observed ? {
        id: observed.id, workflowId: observed.workflow_id, attempt: observed.run_attempt,
        headSha: observed.head_sha, repositoryId: observed.repository.id,
        headRepositoryId: observed.head_repository?.id ?? null,
        status: observed.status === "completed" ? "completed" : "other",
        conclusion: observed.conclusion === null ? "unknown" : observed.conclusion === "success" ? "success" : "other",
        push: observed.event === "push", branchMatches: expected ? observed.head_branch === expected.branch : null,
      } : null;
      let runRelation: Result["runRelation"] = "unknown";
      if (expected && observed) {
        runRelation = observed.id !== expected.runId || observed.workflow_id !== expected.workflowId ||
          observed.repository.id !== expected.repositoryId || observed.head_sha !== expected.headSha ||
          observed.head_branch !== expected.branch || observed.event !== "push" ||
          (observed.head_repository !== null && observed.head_repository.id !== expected.repositoryId) ||
          observed.run_attempt !== expected.runAttempt ? "scope_mismatch" :
          observed.head_repository === null ? "unknown" :
          observed.status !== "completed" ? "not_completed" :
          observed.conclusion !== "success" ? "not_success" :
          observed.run_attempt !== 1 ? "attempt_unverified" : "first_push_success";
      }
      let artifactListSource = c.state;
      let list: Result["list"] = null;
      let artifact: Result["artifact"] = null;
      let artifactRelation: Result["artifactRelation"] = "unknown";
      if (listed) {
        const distinct = new Set(listed.artifacts.map(x => x.id));
        if (distinct.size !== listed.artifacts.length || listed.total_count < distinct.size) {
          artifactListSource = "invalid";
        } else {
          list = { total: listed.total_count, listed: distinct.size, complete: listed.total_count === distinct.size };
          if (expected) {
            const selected = listed.artifacts.find(x => x.id === expected.artifactId);
            if (!selected) artifactRelation = list.complete ? "not_listed" : "partial_page";
            else {
              const parsed = item.safeParse(selected);
              if (!parsed.success) artifactListSource = "invalid";
              else {
                const row = parsed.data, wr = row.workflow_run;
                artifact = { id: row.id, bytes: row.size_in_bytes, expired: row.expired, digest: row.digest ?? null,
                  runId: wr?.id ?? null, repositoryId: wr?.repository_id ?? null, headRepositoryId: wr?.head_repository_id ?? null,
                  headSha: wr?.head_sha ?? null, branchMatches: wr ? wr.head_branch === expected.branch : null };
                artifactRelation = !wr ? "identity_unavailable" :
                  wr.id !== expected.runId || wr.repository_id !== expected.repositoryId ||
                  wr.head_repository_id !== expected.repositoryId || wr.head_sha !== expected.headSha ||
                  wr.head_branch !== expected.branch ? "identity_mismatch" :
                  !row.digest ? "digest_unavailable" :
                  row.digest !== expected.archiveDigest ? "digest_mismatch" : "digest_match";
              }
            }
          }
        }
      }
      const archive: Result["archive"] = d.state === "observed" ? {
        bytes: d.bytes.length, digest: "sha256:" + createHash("sha256").update(d.bytes).digest("hex"),
      } : null;
      const archiveRelation: Result["archiveRelation"] = !archive || !expected ? "unknown" :
        archive.digest !== expected.archiveDigest ? "digest_mismatch" :
        artifactRelation === "digest_match" && archive.bytes !== artifact!.bytes ? "size_mismatch" : "digest_match";
      const inconsistent = runRelation === "scope_mismatch" || artifactRelation === "identity_mismatch" ||
        artifactRelation === "digest_mismatch" || archiveRelation === "digest_mismatch" || archiveRelation === "size_mismatch";
      return { scopeAlias, receiptSource: a.state, runSource: b.state, artifactListSource, archiveSource: d.state,
        expected, run: observedRun, runRelation, list, artifact, artifactRelation, archive, archiveRelation,
        verdict: inconsistent ? "inconsistent_evidence" :
          runRelation === "first_push_success" && artifactRelation === "digest_match" && archiveRelation === "digest_match" ?
          "consistent_first_attempt_archive" : "not_established",
        scopeProvenance: "host_asserted_not_verified", deploymentOutcome: "not_established", requiredChecks: "not_verified" };
    },
  });
}
