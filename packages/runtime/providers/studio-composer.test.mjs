import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startStudio } from "../studio/server.mjs";
import { saveProfile, loadProfile } from "../studio/profiles.mjs";
import { questionCatalog, readQuestion } from "../studio/questions.mjs";
import { collectionRequirements } from "./composition/index.mjs";
import { diagnosticFields } from "./composition/contracts.mjs";

const entries = questionCatalog();
const example = entries.find((q) => q.id === "build_growth").question;

test("The same portable envelope round-trips all Studio and agent questions", async (t) => {
  assert.equal(entries.length, 47);
  assert.equal(new Set(entries.map((q) => q.id)).size, 47);
  const diagnostics = diagnosticFields();
  assert.equal(Object.keys(diagnostics).length, 108);
  globalThis.HUGR_DIAGNOSTICS = diagnostics;
  t.after(() => {
    delete globalThis.HUGR_DIAGNOSTICS;
  });
  const { validateFields } = await import("../studio/composer.mjs");
  for (const { id, kind, question } of entries) {
    const opened = readQuestion(JSON.stringify(question));
    assert.deepEqual(opened, question, id);
    assert.equal(opened.kind, kind);
    assert.equal(opened.id, id);
    if (kind === "recipe") {
      assert.deepEqual(readQuestion(JSON.stringify(question.recipe)), question);
    } else {
      validateFields(opened);
      assert.deepEqual(
        collectionRequirements({ plan: opened.plan }).plan,
        question.plan,
      );
      for (const step of opened.plan.steps)
        assert.ok(Object.hasOwn(diagnostics, step.id));
    }
  }
});

test("Question import rejects host settings, private arguments and extraneous keys", () => {
  const args = structuredClone(example);
  args.plan.steps[0].args = { project: "private" };
  assert.throws(() => readQuestion(JSON.stringify(args)), /private_arguments/);
  assert.deepEqual(
    readQuestion(JSON.stringify(args), { privateArgs: true }),
    args,
  );
  const recipe = entries.find((item) => item.kind === "recipe").question;
  for (const value of [
    { ...example, version: 2 },
    { ...example, kind: "script" },
    { ...example, host: null },
    { ...example, id: "../file" },
    { ...example, plan: { ...example.plan, selection: "private" } },
    { ...recipe, id: "different_id" },
    { ...recipe, host: {} },
  ])
    assert.throws(() => readQuestion(JSON.stringify(value)));
  assert.throws(() =>
    readQuestion('{"id":"a",' + JSON.stringify(example).slice(1)),
  );
});

test("The portable reader and execution planner both reject cycles and ambiguous row comparisons", () => {
  const plan = structuredClone(example.plan);
  plan.version = 2;
  const [a, b] = plan.steps;
  function reject(reason) {
    assert.throws(
      () => readQuestion(JSON.stringify({ ...example, plan })),
      reason,
    );
    assert.throws(() => collectionRequirements({ plan }), /invalid_config/);
  }
  a.dependsOn = [b.id];
  b.dependsOn = [a.id];
  reject(/invalid_dependency/);
  delete a.dependsOn;
  b.checks.push({ field: "rows[].stage", op: "eq", value: "install" });
  reject(/ambiguous_rows/);
});

async function isolate(t) {
  const dir = await mkdtemp(join(tmpdir(), "studio-composer-"));
  const old = process.env.HOME;
  process.env.HOME = dir;
  t.after(async () => {
    if (old === undefined) delete process.env.HOME;
    else process.env.HOME = old;
    await rm(dir, { recursive: true, force: true });
  });
  return dir;
}
test("Composition profiles enforce published contracts without accepting a file selection", async (t) => {
  await isolate(t);
  const profile = { recipe: example, host: null };
  await assert.rejects(
    saveProfile({ ...profile, host: { path: "/private/selection.json" } }),
    /invalid_host/,
  );
  const unknown = structuredClone(profile);
  unknown.recipe.plan.steps[0].checks[0].field = "notAField";
  await assert.rejects(saveProfile(unknown), /invalid_config/);
  await saveProfile(profile);
  assert.deepEqual(await loadProfile(example.id), profile);
});

if (
  (process.env.GITHUB_ACTIONS === "true" && process.platform === "linux") ||
  process.env.HUGR_STUDIO_CHROME
) {
  test("Chrome composes a filtered row check, saves, pins a selection and reopens it", async (t) => {
    const { execFile } = await import("node:child_process");
    const { promisify } = await import("node:util");
    const { bundle } = await import("../studio/bundle.mjs");
    const html = await bundle({ local: true });
    const chromeEnv = { ...process.env };
    const dir = await isolate(t);
    function exercise() {
      const el = (id) => document.getElementById(id);
      const stage = (value) => (document.documentElement.dataset.stage = value);
      const find = (pattern) => document.querySelector(pattern);
      const next = (selector, fn) => {
        const observer = new MutationObserver(() => {
          const item = find(selector);
          if (!item) return;
          observer.disconnect();
          fn(item);
        });
        observer.observe(document.body, {
          childList: true,
          subtree: true,
          attributes: true,
        });
      };
      function button(name) {
        [...el("step-1").querySelectorAll("button")]
          .find((b) => b.textContent === name)
          .click();
      }
      function edit(name, value) {
        const area = find("#step-1 .checkCard");
        const label = [...area.querySelectorAll("label")].find(
          (l) => l.firstChild.textContent === name,
        );
        const control = label.querySelector("select,input");
        control.value = value;
        control.dispatchEvent(
          new Event(control.tagName === "SELECT" ? "change" : "input"),
        );
      }
      let copied;
      Object.defineProperty(navigator, "clipboard", {
        value: {
          writeText: async (value) => {
            copied = value;
          },
        },
      });
      stage("compose");
      find('[data-action="compose"]').click();
      button("+ Filter & aggregate");
      button("Remove");
      stage("filter");
      edit("Rows", "rows");
      button("+ Row filter");
      edit("Where", "stage");
      edit("Value", "install");
      edit("Aggregate", "max");
      edit("Measure", "deltaSeconds");
      find("#step-1 details .toggle input").click();
      stage("save");
      if (document.documentElement.scrollWidth > innerWidth) return;
      find('[data-action="save"]').click();
      next("#hostPath", (input) => {
        stage("pin");
        if (!el("snippet").hidden) return;
        input.value = "/private/selection.json";
        input.dispatchEvent(new Event("input"));
        el("submit").click();
        const args = JSON.parse(copied).mcpServers.my_query.args;
        if (
          args[1] !== "--query-serve" ||
          !/^[0-9a-f]{64}$/.test(args[3]) ||
          args[4] !== input.value
        )
          return;
        el("close").click();
        stage("search");
        next("[data-config]", () => {
          el("search").value = "my_query";
          el("search").dispatchEvent(new Event("input"));
          if (document.querySelectorAll("article").length !== 1) return;
          stage("reopen");
          next("#composerPane:not([hidden]) #step-1", () => {
            const { plan } = JSON.parse(find(".outline pre").textContent);
            if (plan.steps[1].checks[0].where[0].value === "install")
              stage("passed");
          });
          find("[data-open]").click();
        });
        el("exchangeTab").click();
      });
      el("submit").click();
    }
    const { server, url } = await startStudio(
      html + "<script>(" + exercise.toString() + ")()</script>",
      { fetchImpl: () => assert.fail("No provider calls") },
    );
    t.after(() => server.close());
    const { stdout } = await promisify(execFile)(
      process.env.HUGR_STUDIO_CHROME || "google-chrome",
      [
        "--headless",
        "--disable-background-networking",
        "--no-first-run",
        "--disable-dev-shm-usage",
        "--user-data-dir=" + join(dir, "browser"),
        "--window-size=390,850",
        "--virtual-time-budget=10000",
        "--dump-dom",
        url,
      ],
      { timeout: 45000, maxBuffer: 2 * 1024 * 1024, env: chromeEnv },
    );
    assert.equal(
      stdout.match(/<html[^>]*data-stage="([^"]+)"/)?.[1],
      "passed",
      stdout.match(/<p id="error"[^>]*>([^<]+)/)?.[1],
    );
    const result = await loadProfile("my_query");
    assert.equal(result.host, null);
    assert.doesNotMatch(JSON.stringify(result), /selection\.json/);
    const [first, second] = result.recipe.plan.steps;
    assert.deepEqual(second.dependsOn, [first.id]);
    assert.deepEqual(second.checks, [
      {
        rows: "rows",
        where: [{ field: "stage", op: "eq", value: "install" }],
        aggregate: "max",
        field: "deltaSeconds",
        op: "gt",
        value: 0,
      },
    ]);
  });
}
