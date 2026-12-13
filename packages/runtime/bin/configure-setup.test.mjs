import assert from "node:assert/strict";
import { lstat, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Readable } from "node:stream";
import test from "node:test";
import { clientCommand, configure } from "./configure.mjs";
import { archive, packageName } from "./release.mjs";

async function directory(t) {
  const dir = await realpath(await mkdtemp(join(tmpdir(), "hugr setup ")));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function run(path, input) {
  let stdout = "", stderr = "";
  const ok = await configure(path, {
    input: Readable.from(input),
    output: { write: text => { stdout += text; } },
    diagnostics: { write: text => { stderr += text; } },
  });
  return { ok, stdout, stderr };
}

test("occupied paths, dangling symlinks and missing parents fail before prompting or consuming input", async t => {
  const dir = await directory(t);
  const file = join(dir, "private.json"), link = join(dir, "dangling");
  await writeFile(file, "keep");
  await symlink(join(dir, "absent"), link);
  for (const [path, message] of [[file, /already exists/], [link, /already exists/], [dir, /already exists/],
    [join(dir, "absent", "case.json"), /parent directory/]]) {
    let read = false;
    const result = await run(path, (function* () {
      read = true;
      yield "investigate\ndemo\nall\n";
    })());
    assert.equal(read, false);
    assert.equal(result.ok, false);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, message);
    assert.doesNotMatch(result.stderr, /Preset|private.json|dangling|investigate/);
  }
  assert.equal(await readFile(file, "utf8"), "keep");
  assert.ok((await lstat(link)).isSymbolicLink());
});

test("exclusive creation still protects a file or symlink that appears during setup", async t => {
  const dir = await directory(t);
  const target = join(dir, "target");
  await writeFile(target, "untouched");
  for (const link of [false, true]) {
    const path = join(dir, link ? "link" : "file");
    const result = await run(path, (async function* () {
      if (link) await symlink(target, path);
      else await writeFile(path, "untouched");
      yield "demo\n\n";
    })());
    assert.equal(result.ok, false);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, /Added cf_queue_balance/);
    assert.match(result.stderr, /already exists/);
    assert.equal((await lstat(path)).isSymbolicLink(), link);
    assert.equal(await readFile(path, "utf8"), "untouched");
  }
});

test("a second charge gets its own guided selection without widening the first scope", async t => {
  const dir = await directory(t);
  const first = join(dir, "charge-1.json"), second = join(dir, "charge-2.json");
  const a = await run(first, ["stripe\nch_First\n\nstripe\nch_Second\n\n\n"]);
  assert.ok(a.ok, a.stderr);
  assert.match(a.stderr, /already selected.*first scope.*38 distinct/);
  assert.match(a.stderr, /--init \/absolute\/private\/charge-2.json/);
  assert.match(a.stderr, /second charge.*search.*Stripe refunds.*stripe_refund_reconciliation/);
  assert.match(a.stderr, /different server name.*hugr-2.*reconnect/);
  await assert.rejects(lstat(second), { code: "ENOENT" });
  const b = await run(second, ["search\nStripe refunds\nstripe_refund_reconciliation\nch_Second\ntest\nacct_Example\n\n"]);
  assert.ok(b.ok, b.stderr);
  for (const [path, result, id, account] of [[first, a, "ch_First", undefined], [second, b, "ch_Second", "acct_Example"]]) {
    assert.doesNotMatch(result.stderr + result.stdout, /ch_First|ch_Second|acct_Example/);
    assert.deepEqual(JSON.parse(result.stdout).mcpServers.hugr.args.slice(-2), ["--providers", path]);
    const scope = JSON.parse(await readFile(path, "utf8"));
    assert.deepEqual(scope, { version: 1, bindScope: true, sources: [{
      id: "stripe/ops_charge_refund_resolver", options: { mode: "refunds_only", id, live: false },
      ...(account ? { connection: { connectedAccount: account } } : {}),
    }] });
  }
});

test("duplicate non-refund diagnostics get a fresh filename and keep the original selection", async t => {
  const path = join(await directory(t), "selection-2.json");
  const result = await run(path, ["demo\ndemo\n\n"]);
  assert.ok(result.ok, result.stderr);
  assert.match(result.stderr, /--init \/absolute\/private\/another.json/);
  assert.doesNotMatch(result.stderr, /selection-2.json|second charge/);
  assert.deepEqual(JSON.parse(await readFile(path, "utf8")).sources.map(s => s.id), ["cloudflare/platform_incident_triage"]);
});

test("setup reuses the paired release launcher, including npm symlinks, but never pins a temporary cache", async t => {
  const dir = await directory(t);
  const path = join(dir, "my selection.json");
  for (const base of ["package", "installed", "_npx", "dlx"]) {
    const root = base === "package" ? join(dir, base) : join(dir, base, "consumer", "node_modules", packageName);
    const bundle = join(root, "lib", "local-decisions.mjs");
    const launcher = join(root, "bin", packageName + ".mjs");
    const alias = join(dir, base + "-alias");
    await mkdir(dirname(launcher), { recursive: true });
    await writeFile(launcher, "");
    await symlink(launcher, alias);
    for (const launch of ["--providers", "--investigate"]) {
      const pinned = { command: "npx", args: ["--yes", "--ignore-scripts", "--package=" + archive, packageName, launch, path] };
      const local = { command: process.execPath, args: [launcher, launch, path] };
      for (const entry of [launcher, alias]) {
        assert.deepEqual(await clientCommand(launch, path, bundle, entry),
          base === "package" || base === "installed" ? local : pinned);
      }
      assert.deepEqual(await clientCommand(launch, path, bundle, import.meta.filename), pinned);
      assert.deepEqual(await clientCommand(launch, path), pinned);
    }
  }
});
