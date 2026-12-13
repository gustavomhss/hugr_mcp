// Standalone host producer. Paths are CLI arguments only, never MCP input or
// fields from an evidence file. Invoke in CI after the build has finished.
import { createHash } from "node:crypto";
import { isAbsolute } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { loadBytes } from "../files.mjs";
import { buildManifest } from "./supabase.mjs";

async function produce(args) {
  const required = ["ref", "fn", "run", "revision", "coverage", "dependencies", "parameters", "artifact"];
  const { values } = parseArgs({ args, options: {
    ...Object.fromEntries(required.map(key => [key, { type: "string", multiple: true }])),
    "extracted-sha256": { type: "string", multiple: true, default: [] },
    file: { type: "string", multiple: true, default: [] },
  } });
  if (required.some(key => values[key]?.length !== 1) || values.file.length > 64 || values["extracted-sha256"].length > 1) throw Error();
  const [ref, fn, run, revision, coverage, dependencies, parameters, artifact] = required.map(k => values[k][0]);
  const files = values.file.map(pair => {
    const index = pair.indexOf("=");
    if (index <= 0) throw Error();
    return { file: pair.slice(0, index), path: pair.slice(index + 1) };
  });
  const manifest = buildManifest.parse({
    ref, fn, run, revision, coverage, dependenciesSha256: null, parametersSha256: null,
    ...(values["extracted-sha256"].length && { extractedSha256: values["extracted-sha256"][0] }),
    bytes: 0, artifactSha256: null, files: files.map(({ file }) => ({ file, sha256: null })),
  });
  let remaining = 128 * 1024 * 1024;
  async function hash(path, limit) {
    if (!isAbsolute(path)) throw Error();
    const data = await loadBytes(path, Math.min(limit, remaining));
    remaining -= data.length;
    return { bytes: data.length, sha256: createHash("sha256").update(data).digest("hex") };
  }
  const observedAt = Math.floor(Date.now() / 1000);
  const output = await hash(artifact, 64 * 1024 * 1024);
  manifest.bytes = output.bytes;
  manifest.artifactSha256 = output.sha256;
  const componentLimit = 16 * 1024 * 1024;
  manifest.dependenciesSha256 = (await hash(dependencies, componentLimit)).sha256;
  manifest.parametersSha256 = (await hash(parameters, componentLimit)).sha256;
  for (const [index, { path }] of files.entries()) {
    manifest.files[index].sha256 = (await hash(path, componentLimit)).sha256;
  }
  return { ref, fn, observedAt, manifest: buildManifest.parse(manifest) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.stdout.write(JSON.stringify(await produce(process.argv.slice(2))) + "\n");
  } catch {
    process.stderr.write("Cannot create Supabase build manifest. Check CI inputs and file limits.\n");
    process.exitCode = 1;
  }
}
