import assert from "node:assert/strict";
import { lstat, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Readable } from "node:stream";
import test from "node:test";
import { clientCommand, configure } from "./configure.mjs";
import { archive, packageName } from "./release.mjs";
import { tasks } from "../providers/tasks/stripe.examples.mjs";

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

test("one-word shop shortcut saves the same local case and prints a runnable first question", async t => {
  const dir = await directory(t);
  const path = join(dir, "shop.json");
  const result = await run(path, ["shop\n"]);
  assert.ok(result.ok, result.stderr);
  assert.match(result.stderr, /call investigate_latency_spike with {"detail":"evidence"}/);
  assert.doesNotMatch(result.stderr, /_TOKEN|_KEY|Investigation data/);
  assert.deepEqual(JSON.parse(result.stdout).mcpServers.hugr.args.slice(-2), ["--investigate", path]);
  const guided = join(dir, "guided.json");
  assert.ok((await run(guided, ["investigate\ndemo\nall\n"])).ok);
  assert.equal(await readFile(path, "utf8"), await readFile(guided, "utf8"));
});

test("exact tool and source shortcuts disclose launch requirements before private scope and keep it bound", async t => {
  const dir = await directory(t);
  for (const [i, key] of ["stripe_refund_reconciliation", "stripe/ops_charge_refund_resolver"].entries()) {
    const path = join(dir, i + ".json");
    const result = await run(path, [key + "\npi_Example\ntest\nacct_Example\n\n"]);
    assert.ok(result.ok, result.stderr);
    assert.match(result.stderr, /Direct refund status[\s\S]*STRIPE_SECRET_KEY[\s\S]*Charge ID or PaymentIntent/);
    assert.match(result.stderr, /call stripe_refund_reconciliation with {}/);
    assert.doesNotMatch(result.stdout + result.stderr, /pi_Example|acct_Example/);
    assert.deepEqual(JSON.parse(await readFile(path, "utf8")), {
      version: 1, bindScope: true, sources: [{ id: "stripe/ops_charge_refund_resolver",
        options: { mode: "refunds_only", live: false, paymentIntent: "pi_Example" },
        connection: { connectedAccount: "acct_Example" } }],
    });
  }
});

test("search and catalog explain independent evidence before selection, without saving on interruption", async t => {
  const path = join(await directory(t), "selection.json");
  for (const [input, hint] of [
    ["search\nvercel_canary_stable_references\n", /hybrid.*approved revisions[\s\S]*VERCEL_TOKEN/],
    ["catalog\ncloudflare\n", /CLOUDFLARE_API_TOKEN[\s\S]*Hybrid.*approved DNS record plan/],
    ["search\nvercel\nmore\n", /more to see all[\s\S]*6\. vercel_/],
  ]) {
    const result = await run(path, [input]);
    assert.equal(result.ok, false);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, hint);
    assert.match(result.stderr, /Tool number, name or ID.*Setup cancelled/);
    await assert.rejects(lstat(path), { code: "ENOENT" });
  }
});

const deliveryId = "stripe/webhook_delivery_lag_vs_edge";
const delivery = tasks[deliveryId].options;
const guidedDelivery = list => [
  "stripe_destination_delivery_trend", "1", "no", delivery.destination, delivery.duration, delivery.followUp,
  delivery.delayThreshold, delivery.completeThrough, "yes", delivery.baselineStart, list, "1", "yes", "", "",
].join("\n");

test("guided setup saves all 200 delivery attempts from a single answer or local file", async t => {
  const dir = await directory(t);
  const input = join(dir, "private attempts.json");
  await writeFile(input, JSON.stringify(delivery.attempts, null, 2));
  assert.equal(delivery.attempts.length, 200);
  for (const [i, answer] of [JSON.stringify(delivery.attempts), "@" + input].entries()) {
    const path = join(dir, "selection" + i + ".json");
    const result = await run(path, [guidedDelivery(answer)]);
    assert.ok(result.ok, result.stderr);
    assert.match(result.stderr, /options.attempts item count.*one-line JSON array.*@\/absolute\/path.json.*delivery/);
    assert.match(result.stderr, /Read 200 items/);
    assert.doesNotMatch(result.stdout + result.stderr, /private attempts|options.attempts\[1\]|"delivery"/);
    assert.deepEqual(JSON.parse(await readFile(path, "utf8")).sources, [{ id: deliveryId, options: delivery, connection: {} }]);
  }
});

test("guided setup still accepts numeric list counts and nested lists", async t => {
  const dir = await directory(t);
  const path = join(dir, "single.json");
  const row = delivery.attempts[0];
  const single = await run(path, [guidedDelivery([1, row.destination, row.delivery, row.started, row.at, "yes"].join("\n"))]);
  assert.ok(single.ok, single.stderr);
  assert.deepEqual(JSON.parse(await readFile(path, "utf8")).sources[0].options.attempts, [row]);
  const nested = join(dir, "nested.json");
  const rows = [{ event: "evt_Sample", attempt: 1, at: delivery.completeThrough, status: 200 }];
  const answers = ["stripe_destination_delivery_trend", "3", "no", delivery.destination, delivery.duration, delivery.followUp,
    delivery.delayThreshold, delivery.completeThrough, "yes", "we_Sample", "we_Sample", "no", JSON.stringify(rows), "1", "yes", "", ""];
  const result = await run(nested, [answers.join("\n")]);
  assert.ok(result.ok, result.stderr);
  assert.match(result.stderr, /options.attemptLog.rows item count/);
  assert.deepEqual(JSON.parse(await readFile(nested, "utf8")).sources[0].options.attemptLog.rows, rows);
});

test("bad imports and invalid rows never save or echo the supplied data", async t => {
  const dir = await directory(t);
  const path = join(dir, "selection.json");
  const file = join(dir, "private-list.json");
  const link = join(dir, "private-link.json");
  await writeFile(file, "[]");
  await symlink(file, link);
  async function reject(answer, hint) {
    const result = await run(path, [guidedDelivery(answer)]);
    assert.equal(result.ok, false);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, hint);
    assert.doesNotMatch(result.stderr, /PRIVATE_VALUE|private-list|private-link/);
    await assert.rejects(lstat(path), { code: "ENOENT" });
  }
  for (const bad of ['["PRIVATE_VALUE",]', "@private-list.json", "@" + dir, "@" + link])
    await reject(bad, /Could not read the list/);
  for (const malformed of ['["PRIVATE_VALUE"', Buffer.from([0xff]), "[]".padEnd(1024 * 1024 + 1)]) {
    await writeFile(file, malformed);
    await reject("@" + file, /Could not read the list/);
  }
  await writeFile(file, '{"PRIVATE_VALUE":true}');
  await reject("@" + file, /Supply a JSON array/);
  await reject(JSON.stringify(Array(1001).fill(null)), /Supply a JSON array/);
  const invalid = JSON.stringify([{ ...delivery.attempts[0], success: "PRIVATE_VALUE" }]);
  await writeFile(file, invalid);
  for (const answer of [invalid, "@" + file]) await reject(answer, /Invalid preset, options or scope/);
});
