// Linux/macOS archive consumer. No global installation or registry fallback.
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join, resolve, delimiter } from "node:path";
import { tmpdir } from "node:os";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { library, recipeFor } from "../studio/model.mjs";

const exec = promisify(execFile);
const cwd = await mkdtemp(join(tmpdir(), "Studio consumer "));
const archive = resolve(process.argv[2]);
const runtime = fileURLToPath(new URL("../", import.meta.url));
const env = {
  HOME: cwd,
  PATH: process.env.PATH.split(delimiter)
    .filter((p) => !p.includes("node_modules"))
    .join(delimiter),
  npm_config_cache: join(cwd, "empty-cache"),
  npm_config_offline: "true",
  npm_config_ignore_scripts: "true",
  npm_config_audit: "false",
  npm_config_fund: "false",
  npm_config_update_notifier: "false",
};
const options = { cwd, env, timeout: 30000 };
const selection = {
  recipe: recipeFor(library.find((e) => e.id === "work_change")),
  host: {
    version: 1,
    synthetic: false,
    scope: "studio",
    asOf: "now",
    before: [0, 60],
    after: [60, 120],
    cohorts: ["demo"],
    sources: { rest: { api: {}, coverage: "complete" } },
    bindings: { before: ["rest", "before"], after: ["rest", "after"] },
  },
};
async function exercise(exe, args, html, extra) {
  const child = spawn(exe, args, {
    cwd,
    env: { ...env, ...extra },
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const closed = once(child, "close");
  let url;
  try {
    const startup = new Promise((resolve, reject) => {
      let text = "";
      child.stdout.on("data", (bytes) => {
        text += bytes;
        const match = text.match(
          /http:\/\/127\.0\.0\.1:\d+\/#connect=[a-f0-9]{64}/,
        );
        if (match) resolve(new URL(match[0]));
      });
      child.once("exit", () => reject(Error("Studio stopped during launch")));
      child.once("error", reject);
      AbortSignal.timeout(20000).addEventListener(
        "abort",
        () => reject(Error("Studio launch timed out")),
        { once: true },
      );
    });
    url = await startup;
    const page = await fetch(url.origin, { signal: AbortSignal.timeout(5000) });
    assert.equal(page.status, 200);
    assert.equal(page.headers.get("cache-control"), "no-store");
    const content = await page.text();
    assert(content === html, "Studio HTML must match the local source build");
    assert.match(content, /Live data/);
    assert(!content.includes(url.hash.slice(9)));
    const post = async (path, id) => {
      const r = await fetch(url.origin + path, {
        method: "POST",
        signal: AbortSignal.timeout(5000),
        headers: {
          origin: url.origin,
          "content-type": "application/json",
          "x-studio-key": url.hash.slice(9),
          ...(id ? { "x-studio-review": id } : {}),
        },
        body: JSON.stringify(selection),
      });
      return r.json();
    };
    const review = await post("/review");
    if (!extra) {
      assert.deepEqual(review, { error: "not_configured" });
      return;
    }
    assert.equal(review.requests, 4);
    const result = await post("/run", review.id);
    assert.equal(result.findings?.collection.mode, "api");
    assert.equal(result.findings?.delta, -17);
    assert.deepEqual(await post("/run", review.id), {
      error: "review_required",
    });
  } finally {
    // npx starts a shell and a launcher. Stop only this isolated process group.
    if (child.pid)
      try {
        process.kill(-child.pid, "SIGTERM");
      } catch (e) {
        if (e.code !== "ESRCH") throw e;
      }
    await closed;
  }
  await assert.rejects(
    fetch(url.origin, { signal: AbortSignal.timeout(2000) }),
  );
}
try {
  const { stdout: html } = await exec(
    process.execPath,
    ["--import", "tsx", "studio/pack.mjs"],
    { ...options, cwd: runtime },
  );
  await exec(
    "npm",
    [
      "install",
      "--prefix",
      cwd,
      "--offline",
      "--ignore-scripts",
      "--no-save",
      archive,
    ],
    options,
  );
  const installed = join(cwd, "node_modules", "hugr-mcp");
  assert.equal(
    await readFile(join(installed, "lib/studio.html"), "utf8"),
    html,
  );
  const launcher = join(installed, "bin/hugr-mcp.mjs");
  assert.match(
    (await exec("npx", ["hugr-mcp", "--help"], options)).stdout,
    /^  studio  /m,
  );
  await assert.rejects(
    exec(process.execPath, [launcher, "studio", "private-argument"], options),
    (e) =>
      e.code === 1 && e.stdout === "" && !e.stderr.includes("private-argument"),
  );
  await exercise("npx", ["hugr-mcp", "studio"], html);
  // Only this second process sees the fake transport. It cannot call a network provider.
  await exercise(
    process.execPath,
    [
      "--import",
      new URL("studio-api-preload.mjs", import.meta.url).href,
      launcher,
      "studio",
    ],
    html,
    {
      HUGR_WORK_REST_URL: "https://studio.invalid/work",
      HUGR_WORK_REST_TOKEN: "synthetic",
    },
  );
  console.log(
    JSON.stringify({
      offlineInstall: true,
      npxStudio: true,
      sourceParity: true,
      missingCredentialsBlocked: true,
      simulatedChange: -17,
      reviewConsumed: true,
    }),
  );
} finally {
  await rm(cwd, { recursive: true, force: true });
}
