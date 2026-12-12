import { build } from "esbuild";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fingerprint, output, root } from "./compiled.mjs";

// Keep the output at the same depth as src/cli.ts for the inventory URL.
const result = await build({
  absWorkingDir: root,
  entryPoints: ["packages/runtime/src/cli.ts"],
  outfile: join(output, "cli.mjs"),
  platform: "node", format: "esm", target: "node22",
  external: ["@modelcontextprotocol/sdk", "zod"],
  bundle: true, write: false, metafile: true,
});
const files = new Set([
  "pnpm-lock.yaml", "package.json", "catalog/inventory.json",
  "packages/runtime/bin/build-standalone.mjs", "packages/runtime/bin/compiled.mjs",
  "packages/runtime/bin/hugr-mcp.mjs",
]);
for (const input of Object.keys(result.metafile.inputs)) {
  const workspace = input.match(/^(packages\/[^/]+)\/src\//);
  if (!workspace) throw Error("Unexpected bundle input " + input);
  files.add(input);
  files.add(workspace[1] + "/package.json");
}
const inputs = [...files].sort();
const bundle = result.outputFiles[0].contents;
const digest = fingerprint(inputs, bundle);
await mkdir(output, { recursive: true });
async function publish(name, content) {
  const path = join(output, name);
  const tmp = path + "." + process.pid;
  await writeFile(tmp, content);
  await rename(tmp, path);
}
await publish("cli.mjs", bundle);
await publish("inputs.json", JSON.stringify({ files: inputs, digest }) + "\n");
console.log(JSON.stringify({ inputs: inputs.length, bytes: bundle.length, digest }));
