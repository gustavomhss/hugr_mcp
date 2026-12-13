// Run in the production checkout after build:standalone and both smoke runs.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { root } from "../bin/compiled.mjs";

const exec = promisify(execFile);
const [source, compiled] = await Promise.all(process.argv.slice(2).map(async file =>
  JSON.parse(await readFile(file, "utf8"))));
assert.equal(source.standalone, "PASS");
assert.equal(source.compiled, false);
assert.match(source.descriptorsSha256, /^[a-f0-9]{64}$/);
assert.deepEqual(compiled, { ...source, compiled: true });

const cwd = await mkdtemp(join(tmpdir(), "hugr compiled "));
try {
  // Use a tiny, isolated checkout. No changes to the installed product.
  const bin = join(cwd, "packages/runtime/bin");
  const dist = join(cwd, "packages/runtime/dist");
  const launcher = join(bin, "hugr-mcp.mjs");
  const bundle = join(dist, "cli.mjs");
  const manifest = join(dist, "inputs.json");
  const files = ["packages/runtime/src/cli.ts", "catalog/inventory.json"];
  for (const dir of [bin, dist, join(cwd, "packages/runtime/src"), join(cwd, "catalog")]) {
    await mkdir(dir, { recursive: true });
  }
  for (const name of ["compiled.mjs", "hugr-mcp.mjs"]) {
    await copyFile(join(root, "packages/runtime/bin", name), join(bin, name));
  }
  const run = () => exec(process.execPath, [launcher, "--compiled", "--catalog"], { cwd, timeout: 15000 });
  const refuse = () => assert.rejects(run(), error => {
    assert.equal(error.code, 1);
    assert.equal(error.stdout, "");
    assert.match(error.stderr, /build:standalone/);
    return true;
  });
  await refuse();
  const { fingerprint } = await import(pathToFileURL(join(bin, "compiled.mjs")).href);
  const code = 'console.log(JSON.stringify(process.argv.slice(2)))';
  for (const name of files) await writeFile(join(cwd, name), "original");
  await writeFile(bundle, code);
  await writeFile(manifest, JSON.stringify({ files, digest: fingerprint(files, code) }));
  assert.deepEqual(JSON.parse((await run()).stdout), ["--catalog"]);
  for (const name of files) {
    await writeFile(join(cwd, name), "changed");
    await refuse();
    await writeFile(join(cwd, name), "original");
  }
  await writeFile(bundle, code + "\n");
  await refuse();
  await writeFile(bundle, code);
  await writeFile(manifest, "{");
  await refuse();

  const timings = [];
  let catalog;
  for (const mode of ["source", "compiled", "compiled", "source", "source", "compiled"]) {
    const flags = mode === "compiled" ? ["--compiled"] : [];
    const start = performance.now();
    const { stdout, stderr } = await exec(process.execPath,
      [join(root, "packages/runtime/bin/hugr-mcp.mjs"), ...flags, "--catalog"], { cwd });
    timings.push({ mode, ms: Math.round(performance.now() - start) });
    assert.equal(stderr, "");
    assert.equal(JSON.parse(stdout).qualified.length, source.qualified);
    catalog ??= stdout;
    assert.equal(stdout, catalog);
  }
  console.log(JSON.stringify({ parity: "PASS", refusals: 5, timings }));
} finally {
  await rm(cwd, { recursive: true, force: true });
}
