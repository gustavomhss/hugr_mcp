import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const root = fileURLToPath(new URL("../../../", import.meta.url));
export const output = join(root, "packages/runtime/dist");

// A local freshness check, not a signature. Include file names and boundaries.
export function fingerprint(files, bundle) {
  const hash = createHash("sha256");
  for (const name of files) {
    if (!/^[a-zA-Z0-9_./-]+$/.test(name) || name.startsWith("/") || name.split("/").includes("..")) {
      throw Error("unexpected build input");
    }
    const bytes = readFileSync(join(root, name));
    hash.update(JSON.stringify([name, bytes.length])).update(bytes);
  }
  return hash.update(bundle).digest("hex");
}

export function verifyBuild() {
  const { files, digest } = JSON.parse(readFileSync(join(output, "inputs.json"), "utf8"));
  const bundle = readFileSync(join(output, "cli.mjs"));
  if (!Array.isArray(files) || !files.includes("packages/runtime/src/cli.ts") ||
      !files.includes("catalog/inventory.json") || fingerprint(files, bundle) !== digest) {
    throw Error("stale build");
  }
}
