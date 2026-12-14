// Focus on untrusted archive/provenance boundaries, not analyzer semantics.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { archive, archiveName, packageName, tag, version } from "../packages/runtime/bin/release.mjs";
import {
  containedPath, expectedFiles, checkArchiveListing, checkManifest, checkReleaseDocs, checkProjectInput, checkExperimental,
} from "./check-experimental.mjs";

const entries = expectedFiles.map(path => "package/" + path);
const metadata = entries.map(path =>
  (path === "package/bin/hugr-mcp.mjs" ? "-rwxr-xr-x" : "-rw-r--r--")
  + " 0/0 1 1985-10-26 08:15 " + path);
const manifest = {
  name: "hugr-mcp", version, private: false, license: "MIT", type: "module",
  repository: { type: "git", url: "git+https://github.com/gustavomhss/hugr_mcp.git" },
  homepage: "https://github.com/gustavomhss/hugr_mcp",
  engines: { node: ">=22.12.0" }, bin: { "hugr-mcp": "bin/hugr-mcp.mjs" },
  files: expectedFiles.filter(path => path !== "package.json"),
};

test("accepts only the eight declared files with safe archive modes", () => {
  assert.equal(expectedFiles.length, 8);
  assert(expectedFiles.includes("lib/studio.html"));
  assert.throws(() => checkManifest({ ...manifest, files: manifest.files.filter(p => p !== "lib/studio.html") }));
  checkArchiveListing(entries.join("\n"), metadata.join("\n"));
  checkManifest(manifest);
});

test("binds the operational package and GitHub asset to a single release", () => {
  assert.equal(packageName, "hugr-mcp");
  assert.equal(version, "1.3.0");
  assert.equal(tag, "v" + version);
  assert.equal(archiveName, packageName + "-" + version + ".tgz");
  assert.equal(archive, "https://github.com/gustavomhss/hugr_mcp/releases/download/" + tag + "/" + archiveName);
  assert.throws(() => checkManifest({ ...manifest, name: "hugr-mcp-experimental" }));
  assert.throws(() => checkManifest({ ...manifest, version: "0.2.0-beta.2" }));
});

test("rejects stale, substituted or missing package instructions alongside valid examples", () => {
  const demo = { command: "npx", args: ["--yes", "--ignore-scripts", "--package=" + archive, packageName, "--demo"] };
  const block = "```json\n" + JSON.stringify({ mcpServers: { hugr: demo } }) + "\n```\n";
  checkReleaseDocs(block + '```json\n["/path/to/bin.mjs", "--demo"]\n```\n', { demo: true });
  for (const extra of [
    block.replace("--ignore-scripts", "--force"),
    block.replace(archive, "https://example.invalid/" + archiveName),
    "tar -xzf hugr-mcp-experimental-0.2.0-beta.2.tgz",
    "tar -xzf hugr-mcp-0.1.0.tgz",
    archive.replace(tag, "v0.2.0-beta.2").replace(archiveName, "investigation.json"),
  ]) assert.throws(() => checkReleaseDocs(block + extra, { demo: true }));
  assert.throws(() => checkReleaseDocs("", {}));
  assert.throws(() => checkReleaseDocs("--package=" + archive, { demo: true }));
});

test("rejects traversal, absolute, ambiguous and non-string provenance paths before IO", () => {
  for (const path of ["../escape", "/escape", "a/../escape", "a//b", "a/./b", "a\\b", "a\0b", "", null]) {
    assert.throws(() => containedPath("/safe", path));
  }
  assert.equal(containedPath("/safe", "node_modules/.pnpm/zod@4.4.3/node_modules/zod/index.js"),
    "/safe/node_modules/.pnpm/zod@4.4.3/node_modules/zod/index.js");
});

test("rejects duplicate files, undeclared modules and traversal before extraction", () => {
  for (const extra of [entries[0], "package/node_modules/tsx/index.mjs", "package/../escape"]) {
    assert.throws(() => checkArchiveListing([...entries, extra].join("\n"),
      [...metadata, "-rw-r--r-- 0/0 1 1985-10-26 08:15 " + extra].join("\n")));
  }
});

test("rejects symlinks, hardlinks, writable modes and substituted metadata", () => {
  for (const mode of ["lrwxrwxrwx", "hrw-r--r--", "-rw-rw-rw-"]) {
    assert.throws(() => checkArchiveListing(entries.join("\n"),
      [mode + metadata[0].slice(10), ...metadata.slice(1)].join("\n")));
  }
  assert.throws(() => checkArchiveListing(entries.join("\n"), [metadata[1], ...metadata.slice(1)].join("\n")));
});

test("rejects package installation hooks, dependencies and prerelease bin identities", () => {
  for (const key of ["scripts", "dependencies", "devDependencies", "optionalDependencies", "peerDependencies",
    "bundledDependencies", "bundleDependencies"]) {
    assert.throws(() => checkManifest({ ...manifest, [key]: {} }));
  }
  assert.throws(() => checkManifest({ ...manifest, bin: { "hugr-mcp-experimental": "bin/hugr-mcp.mjs" } }));
  assert.throws(() => checkManifest({ ...manifest, version: "0.1.0" }));
  assert.throws(() => checkManifest({ ...manifest, private: true }));
  assert.throws(() => checkManifest({ ...manifest, repository: { type: "git", url: "https://example.invalid" } }));
  assert.throws(() => checkManifest({ ...manifest, bin: { "hugr-mcp": "bin/hugr-mcp-experimental.mjs" } }));
  assert.throws(() => checkManifest({ ...manifest, bin: { ...manifest.bin, extra: "bin/hugr-mcp-experimental.mjs" } }));
});

test("rejects source loaders, production registry, legacy handlers and fixture inputs", () => {
  const decisions = new Set(["packages/stripe/src/tools/tl_ops_charge_refund_resolver/decision.ts"]);
  checkProjectInput([...decisions][0], decisions);
  checkProjectInput("packages/runtime/bin/local-decisions-bundle.mjs", decisions);
  for(const path of ["catalog/release-intelligence.json","packages/runtime/examples/release-intelligence.json",...["release-intelligence","release-collection","release-mcp"].map(x=>"packages/runtime/providers/"+x+".mjs")])checkProjectInput(path,decisions);
  for(const path of ["catalog/ops-intelligence.json","packages/runtime/examples/ops-intelligence.json","packages/runtime/providers/ops-mcp.mjs",
    ...["01","04","10","11","12"].flatMap(id=>["analyze","collect"].map(file=>`packages/runtime/experiments/ops-${id}/${file}.mjs`))])checkProjectInput(path,decisions);
  for(const path of ["packages/runtime/experiments/ops-01/analyze.test.mjs","packages/runtime/experiments/ops-99/collect.mjs",
    "packages/runtime/experiments/ops-04/unreviewed.mjs"])assert.throws(()=>checkProjectInput(path,decisions));
  checkProjectInput("packages/runtime/bin/configure.mjs", decisions);
  checkProjectInput("packages/runtime/bin/release.mjs", decisions);
  for (const name of ["refresh", "isolation", "investigations", "investigation-signals", "investigation-billing", "investigation-review", "revenue", "revenue-collector", "revenue-decisions", "artifacts", "sentry.pagination", "tasks/index", "tasks/bind", "tasks/aws-metrics", "tasks/aws-records",
    "tasks/cloudflare", "tasks/pagerduty", "tasks/sentry", "tasks/stripe", "tasks/supabase", "tasks/vercel"]) {
    checkProjectInput("packages/runtime/providers/" + name + ".mjs", decisions);
  }
  for (const path of [
    "packages/runtime/studio/local.mjs", "packages/runtime/studio/bundle.mjs", "packages/runtime/studio/samples.mjs",
    "packages/runtime/test/studio-api-preload.mjs", "packages/runtime/examples/recipes/checkout.host.json",
    "packages/runtime/bin/local-decisions.mjs", "packages/runtime/src/qualified.ts",
    "packages/stripe/src/tools/tl_ops_charge_refund_resolver/index.ts",
    "packages/runtime/providers/sentry.mock.mjs",
    "packages/runtime/providers/stripe.examples.mjs", "packages/runtime/test/refund-status-preload.mjs",
    "packages/runtime/providers/stripe.tasks.mjs", "packages/runtime/providers/tasks/stripe.examples.mjs",
    "packages/runtime/providers/revenue-unreviewed.mjs", "packages/runtime/providers/revenue.test.mjs",
    "packages/runtime/test/revenue-fixtures.mjs", "packages/runtime/test/revenue-preload.mjs",
    "packages/runtime/providers/tasks/unreviewed.mjs", "packages/runtime/providers/tasks/supabase-build-manifest.mjs",
    "packages/shared/src/protocol/unreviewed-loader.ts", "../elsewhere.ts",
  ]) assert.throws(() => checkProjectInput(path, decisions));
});

test("refuses an existing acceptance filename without deleting an unrelated file", async t => {
  const directory = await mkdtemp(join(await realpath(tmpdir()), "experimental foreign output "));
  const path = join(directory, "acceptance-receipt.json");
  try {
    await writeFile(path, "unrelated user file\n");
    t.mock.method(console, "error", () => {});
    await assert.rejects(checkExperimental(directory), /Acceptance receipt already exists/);
    assert.equal(await readFile(path, "utf8"), "unrelated user file\n");
  } finally { await rm(directory, { recursive: true, force: true }); }
});
