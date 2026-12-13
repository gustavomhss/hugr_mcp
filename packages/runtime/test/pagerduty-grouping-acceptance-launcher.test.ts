import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { expect, it } from "vitest";

const launcher = fileURLToPath(new URL("../bin/pagerduty-grouping-live.mjs", import.meta.url));
const loader = fileURLToPath(new URL("../node_modules/tsx/dist/loader.mjs", import.meta.url));
const fixture = fileURLToPath(new URL("./pagerduty-grouping-acceptance-entry-fixture.ts", import.meta.url));
const run = promisify(execFile);
const startupError = "PagerDuty grouping acceptance startup failed.\n";
const env = {
  HUGR_PAGERDUTY_API_TOKEN: "acceptance_synthetic_token",
  HUGR_PAGERDUTY_REGION: "us",
  HUGR_PAGERDUTY_SERVICE_ID: "S1",
  HUGR_PAGERDUTY_SERVICE_NAME: "Checkout",
};

it("requires exactly --live before importing the loader or starting a host", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "hugr acceptance launcher "));
  try {
    const copy = join(cwd, "pagerduty-grouping-live.mjs");
    await copyFile(launcher, copy);
    const dependency = join(cwd, "node_modules", "tsx");
    await mkdir(dependency, { recursive: true });
    await writeFile(join(dependency, "package.json"), JSON.stringify({ name: "tsx", type: "module", exports: "./index.mjs" }));
    await writeFile(join(dependency, "index.mjs"), 'process.stderr.write("LOADER_IMPORTED\\n");');
    for (const args of [[], ["--unknown"], ["--live", "extra"], ["--live", "--live"]]) {
      await expect(run(process.execPath, [copy, ...args], { cwd, env, timeout: 5000 }))
        .rejects.toMatchObject({ code: 1, stdout: "", stderr: startupError });
    }
    // Prove that the instrumented loader would be visible after explicit opt-in.
    await expect(run(process.execPath, [copy, "--live"], { cwd, env, timeout: 5000 }))
      .rejects.toMatchObject({ code: 1, stdout: "", stderr: "LOADER_IMPORTED\n" + startupError });
  } finally { await rm(cwd, { recursive: true, force: true }); }
});

it("fails with a fixed startup error for missing configuration from an unrelated cwd", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "hugr acceptance no config "));
  try {
    await expect(run(process.execPath, [launcher, "--live"], { cwd, env: {}, timeout: 5000 }))
      .rejects.toMatchObject({ code: 1, stdout: "", stderr: startupError });
  } finally { await rm(cwd, { recursive: true, force: true }); }
});

async function bounded<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([promise, new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(Error("synthetic entry did not close promptly")), ms);
    })]);
  } finally { clearTimeout(timer); }
}

it.each([
  ["eof", 0], ["SIGINT", 130], ["SIGTERM", 143], ["invalid_message", 1],
] as const)("closes the session and SDK transport on %s while a synthetic fetch is active", async (kind, code) => {
  const child = spawn(process.execPath, ["--import", loader, fixture], { cwd: tmpdir(), env, stdio: ["pipe", "pipe", "pipe"] });
  const exit = once(child, "exit");
  let stdout = "", stderr = "", buffer = "";
  let ready!: () => void, started!: () => void;
  const initialized = new Promise<void>(resolve => { ready = resolve; });
  const entered = new Promise<void>(resolve => { started = resolve; });
  child.stdout.on("data", chunk => {
    const text = chunk.toString("utf8");
    stdout += text;
    buffer += text;
    let end;
    while ((end = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, end);
      buffer = buffer.slice(end + 1);
      const message = JSON.parse(line);
      if (message.id === 1 && message.result) ready();
    }
  });
  child.stderr.on("data", chunk => {
    stderr += chunk.toString("utf8");
    if (stderr.includes("HUGR_TEST_FETCH_STARTED\n")) started();
  });
  const send = (message: unknown) => child.stdin.write(JSON.stringify(message) + "\n");
  try {
    send({ jsonrpc: "2.0", id: 1, method: "initialize", params: {
      protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "synthetic-lifecycle", version: "1" },
    } });
    await bounded(initialized, 5000);
    send({ jsonrpc: "2.0", method: "notifications/initialized" });
    send({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "pd_service_grouping_observation", arguments: {} } });
    await bounded(entered, 5000);
    if (kind === "eof") child.stdin.end();
    else if (kind === "invalid_message") child.stdin.write("not a JSON message\n");
    else child.kill(kind);
    // Below the unchanged five-second HTTP deadline: shutdown must abort now.
    expect(await bounded(exit, 2000)).toEqual([code, null]);
    expect(stderr).toBe('HUGR_TEST_FETCH_STARTED\nHUGR_PAGERDUTY_HTTP_ATTEMPT {"attempt":1}\nHUGR_TEST_FETCH_ABORTED\n');
    expect(stderr).not.toContain(env.HUGR_PAGERDUTY_API_TOKEN);
    expect(stdout).not.toContain(env.HUGR_PAGERDUTY_API_TOKEN);
    for (const line of stdout.trim().split("\n")) expect(JSON.parse(line).jsonrpc).toBe("2.0");
  } finally {
    child.stdin.destroy();
    if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
    await exit;
  }
});
