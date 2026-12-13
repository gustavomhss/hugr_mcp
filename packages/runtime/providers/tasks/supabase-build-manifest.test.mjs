import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const cli = new URL("./supabase-build-manifest.mjs", import.meta.url);
const hash = data => createHash("sha256").update(data).digest("hex");

test("CI producer hashes explicit binary inputs, omits paths and rejects ambiguous or unsafe selections", async t => {
  await import(cli);
  const dir = await mkdtemp(join(tmpdir(), "supabase-build-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const ref = "abcdefghijklmnopqrst", artifact = join(dir, "archive");
  const deps = join(dir, "deps"), params = join(dir, "params"), link = join(dir, "link");
  const bytes = Buffer.from([0, 10, 128, 255]);
  await writeFile(artifact, bytes);
  await writeFile(deps, "dependencies");
  await writeFile(params, "private-settings");
  await symlink(artifact, link);
  const run = (...extra) => spawnSync(process.execPath, [
    fileURLToPath(cli), "--ref", ref, "--fn", "worker", "--run", "ci12", "--revision", "a".repeat(40),
    "--coverage", "complete", "--artifact", artifact, "--dependencies", deps, "--parameters", params,
    "--file", "A=" + deps, ...extra,
  ], { encoding: "utf8" });
  const start = Math.floor(Date.now() / 1000);
  const output = run();
  assert.equal(output.status, 0, output.stderr);
  const { observedAt, ...record } = JSON.parse(output.stdout);
  assert(observedAt >= start && observedAt <= Math.floor(Date.now() / 1000));
  assert.deepEqual(record, { ref, fn: "worker", manifest: {
    ref, fn: "worker", run: "ci12", revision: "a".repeat(40), coverage: "complete",
    bytes: 4, artifactSha256: hash(bytes), dependenciesSha256: hash("dependencies"),
    parametersSha256: hash("private-settings"), files: [{ file: "A", sha256: hash("dependencies") }],
  } });
  const extracted = run("--extracted-sha256", hash("canonical"));
  assert.equal(extracted.status, 0);
  assert.equal(JSON.parse(extracted.stdout).manifest.extractedSha256, hash("canonical"));
  assert.equal(run("--extracted-sha256", "bad").status, 1);
  assert.equal(run("--extracted-sha256", hash("a"), "--extracted-sha256", hash("b")).status, 1);
  for (const invalid of ["B=" + link, "A=" + params, "B=relative"]) {
    const failure = run("--file", invalid);
    assert.equal(failure.status, 1);
    assert.equal(failure.stdout, "");
    assert(!failure.stderr.includes(dir));
  }
});
