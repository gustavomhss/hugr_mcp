import assert from "node:assert/strict";
import test from "node:test";
import { join } from "node:path";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { Script } from "node:vm";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readDocument, snapshot } from "./recipes.mjs";
import {
  library,
  metrics,
  readRecipe,
  recipeFor,
  simulate,
} from "../studio/model.mjs";
import { examples, makeSamples, sampleHost } from "../studio/samples.mjs";

const samples = await makeSamples();

test("Studio starts from the portable CLI examples", async () => {
  for (const [i, name] of ["paid-orders", "verified-change"].entries()) {
    assert.deepEqual(
      recipeFor(library[i]),
      await readDocument(join(examples, name + ".json")),
    );
  }
});

for (const entry of library)
  test(
    entry.id + " matches the MCP snapshot for each permitted binding",
    async () => {
      const { sources } = metrics[entry.metric];
      const serialized = JSON.stringify(recipeFor(entry));
      assert.deepEqual(readRecipe(serialized), entry);
      for (const first of sources)
        for (const second of sources) {
          if (first === second && entry.op === "reconcile") continue;
          const { result, recipe } = simulate(
            { ...entry, first, second, scenario: 0 },
            samples,
          );
          assert.equal(JSON.stringify(recipe), serialized);
          const host = await sampleHost({ ...entry, first, second });
          const task = await snapshot(recipe, host, examples);
          const report = await task.invoke({}, new AbortController().signal);
          assert.equal(report.isError, undefined);
          const findings = report.structuredContent.findings;
          for (const [k, v] of Object.entries(result))
            assert.deepEqual(findings[k], v, k);
        }
    },
  );

test("Conflicts and missing evidence withhold checked results", () => {
  for (const entry of library.filter((e) => e.verify)) {
    for (const scenario of [1, 2]) {
      const [first, second] = metrics[entry.metric].sources;
      const { result } = simulate(
        { ...entry, first, second, scenario },
        samples,
      );
      assert.equal(
        result.status,
        entry.metric === "shop" && scenario === 1 ? "conflict" : "inconclusive",
      );
      assert.equal(result.delta, null);
      assert.equal(result.steps.at(-1).delta, null);
    }
  }
  assert.throws(
    () =>
      simulate(
        { ...library[2], first: "stripe", second: "stripe", scenario: 0 },
        samples,
      ),
    { code: "same_source" },
  );
  assert.throws(
    () =>
      simulate(
        { ...library[2], first: "csv", second: "stripe", scenario: 0 },
        samples,
      ),
    { code: "invalid_binding" },
  );
});

test("Imports round-trip only supported structures and cannot carry host data", () => {
  const r = recipeFor({
    ...library[0],
    id: "mine",
    first: "stripe",
    second: "abacatepay",
    scenario: 2,
  });
  const text = JSON.stringify(r);
  assert.doesNotMatch(text, /stripe|abacatepay|scenario|bindings|sources/);
  assert.deepEqual(recipeFor(readRecipe(text)), r);
  for (const extra of [
    { version: 2 },
    { id: "constructor" },
    { id: "bad id" },
    { sources: {} },
    { steps: [] },
    { bindings: {} },
    { file: "private.csv" },
  ])
    assert.throws(() => readRecipe(JSON.stringify({ ...r, ...extra })));
  assert.throws(() =>
    readRecipe(text.replace('{"version"', '{"version":1,"version"')),
  );
  assert.throws(() => readRecipe(text + " ".repeat(32768)));
});

test("Standalone HTML bundles the browser runtime without host files", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "hugr-studio-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, "studio.html");
  await promisify(execFile)(
    process.execPath,
    ["--import", "tsx", "studio/build.mjs", path],
    { cwd: join(examples, "../..") },
  );
  const html = await readFile(path, "utf8");
  assert.doesNotMatch(
    html,
    /cohorts\.csv|ch_A|bill_A|<script src|\/\*SCRIPT\*\/|\/\*STYLES\*\//,
  );
  assert.doesNotMatch(html, /X-Studio-Key|HUGR_WORK_REST_TOKEN|\/review"|\/run"/);
  const [, code] = html.match(/<script>([\s\S]+)<\/script>/);
  assert.ok(code.includes("commerce.order.fully_paid_face_value.v1"));
  new Script(code);
});

test("Both clouds withhold changes on partial and empty later exports", () => {
  const entry = library.find((x) => x.metric === "cloud");
  for (const first of metrics.cloud.sources)
    for (const second of metrics.cloud.sources)
      for (const scenario of [1, 2]) {
        const { result } = simulate(
          { ...entry, first, second, scenario },
          samples,
        );
        assert.equal(result.status, "inconclusive");
        assert.equal(result.delta, null);
      }
});
