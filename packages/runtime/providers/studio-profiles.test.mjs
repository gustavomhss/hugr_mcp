import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, chmod, symlink, stat, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startStudio } from "../studio/server.mjs";
import { recipeFor, templates } from "../studio/model.mjs";
import {
  saveProfile,
  loadProfile,
  listProfiles,
  fingerprint,
  privateDirectory,
} from "../studio/profiles.mjs";

const recipe = recipeFor(templates.find((t) => t.id === "verified_change"));
const end = Math.floor(Date.now() / 60_000) * 60 - 120;
const host = {
  version: 1,
  scope: "private_store",
  synthetic: false,
  asOf: "now",
  before: [end - 600, end - 300],
  after: [end - 300, end],
  cohorts: ["fast", "slow"],
  sources: {
    rest: { api: {}, coverage: "complete" },
    graphql: { api: {}, coverage: "partial" },
  },
  bindings: {
    baseline: ["rest", "before"],
    recent: ["graphql", "after"],
    audit_baseline: ["graphql", "before"],
    audit_recent: ["rest", "after"],
  },
};
const env = {
  HUGR_WORK_REST_URL: "https://private.invalid/records",
  HUGR_WORK_REST_TOKEN: "private-token",
  HUGR_WORK_GRAPHQL_URL: "https://other.invalid/graphql",
  HUGR_WORK_GRAPHQL_TOKEN: "private-token",
};

async function isolate(t) {
  const dir = await mkdtemp(join(tmpdir(), "studio-home-"));
  const original = process.env.HOME;
  process.env.HOME = dir;
  t.after(async () => {
    if (original === undefined) delete process.env.HOME;
    else process.env.HOME = original;
    await rm(dir, { recursive: true, force: true });
  });
  return dir;
}

async function launch(t, html = "<p>Studio</p>") {
  const { url, server } = await startStudio(html, {
    env,
    fetchImpl: () => assert.fail("Saving cannot read a provider"),
  });
  t.after(() => server.close());
  const { origin, hash } = new URL(url);
  async function post(input, ticket, path = "/profiles", key = hash.slice(9)) {
    const res = await fetch(origin + path, {
      method: "POST",
      headers: {
        origin,
        "content-type": "application/json",
        "x-studio-key": key,
        ...(ticket && { "x-studio-review": ticket }),
      },
      body: JSON.stringify(input),
    });
    const raw = await res.text();
    assert.doesNotMatch(raw, /private-token|private\.invalid|other\.invalid/);
    return JSON.parse(raw);
  }
  return { post, url, server };
}

test("A reviewed profile survives a new Studio origin, private bindings stay off the listing and MCP config", async (t) => {
  await isolate(t);
  const { post, server } = await launch(t);
  const profile = { recipe, host };
  const save = { action: "save", ...profile };
  const review = async () => (await post(profile, null, "/review")).id;
  assert.equal((await post(save)).error, "review_required");
  const old = await review();
  assert.ok(old);
  assert.equal(
    (await post({ ...save, host: { ...host, scope: "other" } }, old)).error,
    "review_required",
  );
  assert.equal((await post(save, old)).error, "review_required");
  const ticket = await review();
  const { config } = await post(save, ticket);
  assert.deepEqual(config.mcpServers[recipe.id].args.slice(1), [
    "--query-serve",
    recipe.id,
    fingerprint(profile),
  ]);
  assert.equal((await post(save, ticket)).error, "review_required");
  assert.doesNotMatch(JSON.stringify(config), /private_store|cohorts|sources/);
  const path = join(await privateDirectory(), recipe.id + ".json");
  assert.doesNotMatch(await readFile(path, "utf8"), /private-token|\.invalid/);
  assert.equal((await stat(path)).mode & 0o777, 0o600);
  assert.equal((await stat(await privateDirectory())).mode & 0o777, 0o700);
  server.close();
  const other = await launch(t);
  const request = { action: "open", id: recipe.id };
  assert.equal(
    (await other.post(request, null, "/profiles", "bad")).error,
    "reconnect",
  );
  assert.deepEqual(await other.post({ action: "list" }), {
    items: [{ recipe, live: true }],
  });
  assert.deepEqual(await other.post(request), profile);
  assert.deepEqual(await other.post({ ...request, action: "config" }), {
    config,
    live: true,
  });
  assert.deepEqual(await other.post({ ...request, action: "remove" }), {
    removed: true,
  });
  assert.deepEqual(await listProfiles(), []);
  const sample = { recipe, host: null };
  const demo = await other.post({ action: "save", ...sample });
  assert.notDeepEqual(demo.config, config);
  assert.deepEqual(await loadProfile(recipe.id), sample);
  assert.equal(
    (await other.post({ action: "save", ...sample })).error,
    "duplicate",
  );
});

test("Profiles reject credential fields, untrusted paths, unsafe permissions and links", async (t) => {
  await isolate(t);
  const profile = { recipe, host: null };
  await assert.rejects(
    saveProfile({ recipe, host: { ...host, token: "private-token" } }),
  );
  await assert.rejects(
    saveProfile({ recipe: { ...recipe, host }, host: null }),
  );
  await assert.rejects(loadProfile("../private"), /invalid_id/);
  await assert.rejects(privateDirectory("../private"));
  await saveProfile(profile);
  const dir = await privateDirectory();
  const path = join(dir, recipe.id + ".json");
  await chmod(path, 0o644);
  await assert.rejects(loadProfile(recipe.id));
  await chmod(path, 0o600);
  await symlink(path, join(dir, "linked.json"));
  await assert.rejects(loadProfile("linked"));
  await chmod(dir, 0o755);
  await assert.rejects(loadProfile(recipe.id), /storage/);
});

if (
  (process.env.GITHUB_ACTIONS === "true" && process.platform === "linux") ||
  process.env.HUGR_STUDIO_CHROME
) {
  test("Chrome saves a live selection, copies a pinned MCP config and reopens the exact form", async (t) => {
    const { execFile } = await import("node:child_process");
    const { promisify } = await import("node:util");
    const { bundle } = await import("../studio/bundle.mjs");
    const html = await bundle({ local: true });
    const chromeEnv = { ...process.env };
    const dir = await isolate(t);
    function exercise() {
      let copied;
      Object.defineProperty(navigator, "clipboard", {
        value: {
          writeText: async (value) => {
            copied = value;
          },
        },
      });
      const el = (id) => document.getElementById(id);
      const stage = (name) => (document.documentElement.dataset.stage = name);
      const wait = (condition, then) => {
        const observer = new MutationObserver(() => {
          if (!condition()) return;
          observer.disconnect();
          then();
        });
        observer.observe(document.body, {
          childList: true,
          subtree: true,
          attributes: true,
        });
      };
      stage("start");
      el("liveMode").click();
      el("metric").value = "shop";
      el("metric").dispatchEvent(new Event("change"));
      el("verify").click();
      el("swap").click();
      const fields = el("selection").elements;
      fields.scope.value = "private_store";
      fields.cohorts.value = "fast, slow";
      fields["rest.rest.complete"].checked = true;
      document.querySelector('[data-action="save"]').click();
      el("name").value = "support_review";
      stage("review");
      wait(
        () => el("saveReview"),
        () => {
          if (!el("saveReview").textContent.includes("8 provider requests") ||
              !el("body").textContent.includes("order or posting data")) return;
          stage("save");
          el("submit").click();
        },
      );
      wait(
        () => el("snippet"),
        () => {
          if (copied !== el("snippet").value) return;
          const config = JSON.parse(el("snippet").value);
          const args = config.mcpServers.support_review.args;
          if (args[1] !== "--query-serve" || !/^[0-9a-f]{64}$/.test(args[3]))
            return;
          el("close").click();
          stage("exchange");
          wait(
            () => document.querySelector("[data-config]"),
            () => {
              stage("reopen");
              wait(
                () => el("selection"),
                () => {
                  const saved = el("selection").elements;
                  if (
                    saved.scope.value !== "private_store" ||
                    saved.cohorts.value !== "fast, slow" ||
                    !saved["rest.rest.complete"].checked ||
                    saved["graphql.graphql.complete"].checked ||
                    el("pick0").value !== "json" ||
                    el("pick1").value !== "csv" ||
                    !el("verify").checked
                  )
                    return;
                  stage("passed");
                },
              );
              document.querySelector("[data-open]").click();
            },
          );
          el("exchangeTab").click();
        },
      );
      el("submit").click();
    }
    const { url } = await launch(
      t,
      html + "<script>(" + exercise.toString() + ")()</script>",
    );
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
      { timeout: 45000, maxBuffer: 1024 * 1024, env: chromeEnv },
    );
    assert.equal(stdout.match(/<html[^>]*data-stage="([^"]+)"/)?.[1], "passed");
    assert.equal(
      (await loadProfile("support_review")).host.scope,
      "private_store",
    );
  });
}
