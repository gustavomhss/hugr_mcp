// Read trusted exports in place. All paths, column names and scope predicates
// come from the host selection. Exported values cannot request more files.
import { isAbsolute } from "node:path";
import { z } from "zod";
import { loadBytes } from "./files.mjs";
import { CollectionFailure } from "./transport.mjs";

const fail = code => { throw new CollectionFailure(code); };
const name = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,63}$/)
  .refine(key => !Object.hasOwn(Object.prototype, key) && key !== "prototype");
const pointer = z.string().max(512).regex(/^(?:\/([^~/]|~[01])*){0,16}$/);
const member = pointer.refine(value => value.length > 0);
const boundedMap = (key, value) => z.record(key, value)
  .refine(map => Object.keys(map).length > 0 && Object.keys(map).length <= 32);
const rows = z.strictObject({ from: pointer, columns: boundedMap(name, member) });
export const artifactConfig = z.array(z.strictObject({
  file: z.string().min(1).max(4096).refine(isAbsolute),
  format: z.enum(["json", "jsonl"]).default("json"),
  match: boundedMap(member, z.union([z.string().min(1).max(256), z.int(), z.boolean()])),
  observedAt: member,
  maxAgeSeconds: z.int().min(1).max(90 * 86400).default(86400),
  fields: boundedMap(name, z.union([member, rows])),
})).min(1).max(4);

const limit = 1024 * 1024;
const timestamp = z.iso.datetime();
function lookup(root, path) {
  let value = root;
  for (const part of path.split("/").slice(1)) {
    const key = part.replaceAll("~1", "/").replaceAll("~0", "~");
    if (!value || typeof value !== "object" || !Object.hasOwn(value, key)
        || (Array.isArray(value) && !/^(0|[1-9]\d*)$/.test(key))) fail("evidence_mismatch");
    value = value[key];
  }
  return value;
}

function checkRow(row, spec, now) {
  for (const [path, expected] of Object.entries(spec.match)) {
    if (lookup(row, path) !== expected) fail("evidence_mismatch");
  }
  const time = lookup(row, spec.observedAt);
  const at = typeof time === "string" && timestamp.safeParse(time).success ? Date.parse(time) / 1000 : time;
  if (!Number.isFinite(at) || at < 0 || (typeof time === "number" && !Number.isSafeInteger(time))) {
    fail("invalid_evidence");
  }
  if (at > now || now - at > spec.maxAgeSeconds) fail("evidence_stale");
  return Math.floor(at) + spec.maxAgeSeconds + 1;
}

export function validateArtifacts({ options, artifacts, evidence, migrations }, entry) {
  if (!artifacts) return;
  if (!entry.kind || evidence || migrations) fail("invalid_config");
  const seen = new Set(Object.keys(options));
  for (const spec of artifacts) {
    for (const [field, selector] of Object.entries(spec.fields)) {
      if (!entry.evidenceFields?.includes(field) || seen.has(field)) fail("invalid_config");
      if (spec.format === "jsonl" && selector.from !== "") fail("invalid_config");
      seen.add(field);
    }
  }
}

export async function readArtifacts(artifacts, options, now) {
  let validUntil = Infinity;
  let remaining = limit;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  for (const spec of artifacts) {
    const text = decoder.decode(await loadBytes(spec.file, limit));
    const lines = spec.format === "jsonl";
    const records = lines ? text.trimEnd().split(/\r?\n/) : [text];
    if (records.length > 4096) fail("invalid_evidence");
    const documents = records.map(line => JSON.parse(line));
    for (const doc of documents) validUntil = Math.min(validUntil, checkRow(doc, spec, now));
    const root = lines ? documents : documents[0];
    for (const [field, selector] of Object.entries(spec.fields)) {
      if (typeof selector === "string") {
        options[field] = lookup(root, selector);
      } else {
        const source = lookup(root, selector.from);
        if (!Array.isArray(source) || source.length > 4096) fail("invalid_evidence");
        const columns = Object.entries(selector.columns);
        options[field] = source.map(row => Object.fromEntries(columns.map(([key, path]) => [key, lookup(row, path)])));
      }
      remaining -= Buffer.byteLength(JSON.stringify(options[field]));
      if (remaining < 0) fail("invalid_evidence");
    }
  }
  return validUntil;
}
