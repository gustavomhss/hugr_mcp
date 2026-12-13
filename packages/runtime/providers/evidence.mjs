// Independent records arrive from trusted local producers. Never interpret file
// contents as additional paths, provider credentials, or network destinations.
import { createHash } from "node:crypto";
import { isAbsolute } from "node:path";
import { z } from "zod";
import { loadFile, migrationManifest } from "./files.mjs";
import { readArtifacts, validateArtifacts } from "./artifacts.mjs";
import { canonical } from "./history.mjs";
import { CollectionFailure } from "./transport.mjs";

const path = z.string().min(1).max(4096).refine(isAbsolute);
export const migrationConfig = z.strictObject({
  directory: path, revision: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
});
export const evidenceConfig = z.strictObject({
  file: path,
  fields: z.array(z.string()).min(1).max(32),
  maxAgeSeconds: z.int().min(1).max(90 * 86400).default(86400),
});
const envelope = z.strictObject({
  version: z.literal(1), id: z.string(), scopeSha256: z.string(),
  observedAt: z.int().nonnegative(), options: z.record(z.string(), z.unknown()),
});
const fail = code => { throw new CollectionFailure(code); };

export function template(source, entry) {
  const { id, options, evidence, migrations, connection = {} } = source;
  if (!entry || !options || typeof options !== "object" || Array.isArray(options)) fail("invalid_config");
  validateArtifacts(source, entry);
  if (migrations && (id !== "supabase/schema_deploy_gate" || Object.hasOwn(options, "manifest"))) {
    fail("invalid_config");
  }
  if (!evidence) return null;
  const fields = [...evidence.fields].sort();
  if (new Set(fields).size !== fields.length || fields.some(key =>
    !entry.evidenceFields?.includes(key) || Object.hasOwn(options, key) || (key === "manifest" && migrations))) {
    fail("invalid_config");
  }
  const scope = canonical({ id, connection, options, fields, migrations });
  const scopeSha256 = createHash("sha256").update(JSON.stringify(scope)).digest("hex");
  return { version: 1, id, scopeSha256, observedAt: null, options: Object.fromEntries(fields.map(k => [k, null])) };
}

export async function mergeOptions(source, entry, now) {
  const expected = template(source, entry);
  const { options, evidence, migrations, artifacts } = source;
  try {
    const result = { ...options };
    let validUntil = artifacts ? await readArtifacts(artifacts, result, now) : Infinity;
    if (expected) {
      const input = envelope.parse(await loadFile(evidence.file));
      if (input.id !== expected.id || input.scopeSha256 !== expected.scopeSha256 ||
          Object.keys(input.options).length !== evidence.fields.length ||
          evidence.fields.some(key => !Object.hasOwn(input.options, key))) fail("evidence_mismatch");
      if (input.observedAt > now || now - input.observedAt > evidence.maxAgeSeconds) fail("evidence_stale");
      validUntil = input.observedAt + evidence.maxAgeSeconds + 1;
      for (const key of evidence.fields) result[key] = input.options[key];
    }
    if (migrations) result.manifest = await migrationManifest(migrations.directory, migrations.revision);
    return { options: entry.config.parse(result), validUntil };
  } catch (err) {
    if (err instanceof CollectionFailure) throw err;
    fail(evidence || migrations || artifacts ? "invalid_evidence" : "invalid_config");
  }
}
