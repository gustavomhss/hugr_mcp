import { constants } from "node:fs";
import { open, type FileHandle } from "node:fs/promises";
import { createHash, createHmac } from "node:crypto";
import { isAbsolute } from "node:path";
import { z } from "zod";
import { defineObservationTool } from "../observation-tool.js";

export const PLAN_DIFF_NAME = "terraform_reviewed_plan_evidence_diff";
const MAX_FILE_BYTES = 16 * 1024 * 1024;
const MAX_ROWS = 4096;
const hex = z.string().regex(/^[0-9a-f]{64}$/);
const scopeSchema = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/);
const fileState = z.enum(["observed", "unavailable", "invalid", "too_large"]);
const projectionState = z.enum(["observed", "partial", "unavailable", "invalid", "too_large", "unsupported"]);
const action = z.enum(["no-op", "create", "read", "update", "delete", "delete,create", "create,delete"]);
const rowSchema = z.strictObject({
  mode: z.enum(["managed", "data"]), action, previousKey: hex.nullable(), deposed: z.boolean(), importing: z.boolean(),
});
const flagsSchema = z.strictObject({
  formatVersion: z.string().regex(/^1\.[0-9]{1,6}$/).nullable(),
  complete: z.boolean().nullable(), errored: z.boolean().nullable(), applyable: z.boolean().nullable(),
});
const sideSchema = z.strictObject({
  artifactState: fileState, artifactSha256: hex.nullable(),
  exportState: projectionState, exportSha256: hex.nullable(),
  flags: flagsSchema, listedRows: z.number().int().min(0).max(MAX_ROWS).nullable(),
});
const findings = z.strictObject({
  scopeAlias: scopeSchema,
  scopeProvenance: z.literal("host_asserted_not_verified"),
  artifactRelation: z.enum(["same_sha256", "different_sha256", "unknown"]),
  actionComparison: z.enum(["complete_list_match", "complete_list_diff", "inconsistent_same_artifact", "partial_observations", "unavailable"]),
  reviewed: sideSchema, selected: sideSchema,
  unchangedRows: z.number().int().nonnegative().nullable(),
  differences: z.array(z.strictObject({ key: hex, reviewed: rowSchema.nullable(), selected: rowSchema.nullable() })),
  applyOutcome: z.literal("not_established"),
  semanticEquivalence: z.literal("not_established"),
});
type Row = z.infer<typeof rowSchema>;
type Flags = z.infer<typeof flagsSchema>;
type Side = z.infer<typeof sideSchema>;
type Findings = z.infer<typeof findings>;
type FileRead = { state: "observed"; bytes: Buffer } | { state: Exclude<z.infer<typeof fileState>, "observed"> };
type Projection = { state: z.infer<typeof projectionState>; flags: Flags; rows: Map<string, Row> | null };
const blankFlags = (): Flags => ({ formatVersion: null, complete: null, errored: null, applyable: null });
const digest = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
const safeAddress = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= 4096;
const refKey = (key: Buffer, scope: string, address: string, deposed: string | null) =>
  createHmac("sha256", key).update(JSON.stringify([scope, address, deposed])).digest("hex");

async function readBounded(path: string, signal: AbortSignal): Promise<FileRead> {
  signal.throwIfAborted();
  let handle: FileHandle | undefined;
  try {
    handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const before = await handle.stat();
    if (!before.isFile() || before.size === 0) return { state: "invalid" };
    if (before.size > MAX_FILE_BYTES) return { state: "too_large" };
    const bytes = Buffer.alloc(before.size);
    let offset = 0;
    while (offset < bytes.length) {
      signal.throwIfAborted();
      const { bytesRead } = await handle.read(bytes, offset, Math.min(64 * 1024, bytes.length - offset), offset);
      if (!bytesRead) return { state: "invalid" };
      offset += bytesRead;
    }
    const probe = await handle.read(Buffer.alloc(1), 0, 1, offset);
    const after = await handle.stat();
    signal.throwIfAborted();
    if (probe.bytesRead || after.size !== before.size || after.mtimeMs !== before.mtimeMs || after.ctimeMs !== before.ctimeMs)
      return { state: "invalid" };
    return { state: "observed", bytes };
  } catch {
    signal.throwIfAborted();
    return { state: "unavailable" };
  } finally {
    await handle?.close();
  }
}

function project(bytes: Buffer, scope: string, key: Buffer): Projection {
  const flags = blankFlags();
  const reject = (state: Projection["state"]): Projection => ({ state, flags, rows: null });
  let raw: unknown;
  try { raw = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); }
  catch { return reject("invalid"); }
  if (!record(raw) || typeof raw.format_version !== "string") return reject("invalid");
  if (!/^1\.[0-9]{1,6}$/.test(raw.format_version)) return reject("unsupported");
  flags.formatVersion = raw.format_version;
  // A state export does not carry these plan markers. Missing older plan flags
  // are unknown rather than a fabricated complete plan.
  if (!Array.isArray(raw.resource_changes)) return reject("invalid");
  if (!record(raw.configuration) || !record(raw.planned_values)) return reject("invalid");
  for (const field of ["complete", "errored", "applyable"] as const) {
    const v = raw[field];
    if (v !== undefined && typeof v !== "boolean") return reject("invalid");
    flags[field] = typeof v === "boolean" ? v : null;
  }
  if (raw.resource_changes.length > MAX_ROWS) return reject("too_large");
  const rows = new Map<string, Row>();
  for (const item of raw.resource_changes) {
    if (!record(item) || !safeAddress(item.address) || (item.mode !== "managed" && item.mode !== "data") ||
        !record(item.change) || !Array.isArray(item.change.actions)) return reject("invalid");
    if (item.deposed !== undefined && !safeAddress(item.deposed)) return reject("invalid");
    if (item.previous_address !== undefined && !safeAddress(item.previous_address)) return reject("invalid");
    if (item.change.importing !== undefined && !record(item.change.importing)) return reject("invalid");
    const seq = item.change.actions;
    if (seq.some(v => typeof v !== "string")) return reject("invalid");
    const candidate = action.safeParse(seq.join(","));
    // Do not allow a single comma-containing string to impersonate replacement.
    if (!candidate.success || JSON.stringify(seq) !== JSON.stringify(candidate.data.split(","))) return reject("unsupported");
    const k = refKey(key, scope, item.address, typeof item.deposed === "string" ? item.deposed : null);
    if (rows.has(k)) return reject("invalid");
    rows.set(k, { mode: item.mode, action: candidate.data,
      previousKey: typeof item.previous_address === "string" ? refKey(key, scope, item.previous_address, null) : null,
      deposed: item.deposed !== undefined, importing: item.change.importing !== undefined });
  }
  return { state: flags.complete === true && flags.errored === false ? "observed" : "partial", flags, rows };
}

export type PlanDiffConfig = { scopeAlias: string; reviewedArtifact: string; reviewedExport: string; selectedArtifact: string; selectedExport: string };
async function observe(artifactPath: string, exportPath: string, scope: string, key: Buffer, signal: AbortSignal): Promise<{ side: Side; rows: Map<string, Row> | null }> {
  const artifact = await readBounded(artifactPath, signal);
  const artifactSha256 = artifact.state === "observed" ? digest(artifact.bytes) : null;
  const exported = await readBounded(exportPath, signal);
  const projection = exported.state === "observed" ? project(exported.bytes, scope, key) :
    { state: exported.state, flags: blankFlags(), rows: null } as const;
  signal.throwIfAborted();
  return { side: { artifactState: artifact.state, artifactSha256, exportState: projection.state,
    exportSha256: exported.state === "observed" ? digest(exported.bytes) : null,
    flags: projection.flags, listedRows: projection.rows?.size ?? null }, rows: projection.rows };
}

export function createPlanDiffTool(config: PlanDiffConfig, aliasKey: Buffer) {
  const scope = scopeSchema.parse(config.scopeAlias);
  const paths = [config.reviewedArtifact, config.reviewedExport, config.selectedArtifact, config.selectedExport];
  if (paths.some(p => typeof p !== "string" || !isAbsolute(p)) || aliasKey.length !== 32) throw Error("invalid plan diff configuration");
  const key = Buffer.from(aliasKey);
  const [reviewedArtifact, reviewedExport, selectedArtifact, selectedExport] = paths as [string, string, string, string];
  return defineObservationTool({
    id: "terraform/reviewed_vs_applied_plan_diff", name: PLAN_DIFF_NAME,
    description: "Compare host-selected local saved-plan bytes and pseudonymized listed resource actions; no proof of approval, apply or semantic equivalence.",
    input: z.strictObject({}), findings,
    async run(_input, signal): Promise<Findings> {
      const reviewed = await observe(reviewedArtifact, reviewedExport, scope, key, signal);
      const selected = await observe(selectedArtifact, selectedExport, scope, key, signal);
      const a = reviewed.side.artifactSha256, b = selected.side.artifactSha256;
      const artifactRelation = a === null || b === null ? "unknown" : a === b ? "same_sha256" : "different_sha256";
      const differences: Findings["differences"] = [];
      let unchangedRows: number | null = null;
      let actionComparison: Findings["actionComparison"] = "unavailable";
      if (reviewed.rows && selected.rows) {
        unchangedRows = 0;
        for (const k of [...new Set([...reviewed.rows.keys(), ...selected.rows.keys()])].sort()) {
          signal.throwIfAborted();
          const left = reviewed.rows.get(k) ?? null, right = selected.rows.get(k) ?? null;
          if (JSON.stringify(left) === JSON.stringify(right)) unchangedRows++;
          else differences.push({ key: k, reviewed: left, selected: right });
        }
        actionComparison = reviewed.side.exportState !== "observed" || selected.side.exportState !== "observed" ? "partial_observations" :
          differences.length === 0 ? "complete_list_match" : artifactRelation === "same_sha256" ? "inconsistent_same_artifact" : "complete_list_diff";
      }
      return { scopeAlias: scope, scopeProvenance: "host_asserted_not_verified", artifactRelation, actionComparison,
        reviewed: reviewed.side, selected: selected.side, unchangedRows, differences,
        applyOutcome: "not_established", semanticEquivalence: "not_established" };
    },
  });
}
