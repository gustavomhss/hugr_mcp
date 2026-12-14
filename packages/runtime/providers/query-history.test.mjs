import assert from "node:assert/strict";
import test from "node:test";
import {
  mkdtemp,
  readFile,
  chmod,
  stat,
  writeFile,
  symlink,
  unlink,
  rm,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readHistory, watchQuery } from "./query-history.mjs";

const work = {
  version: 1,
  scope: "private-store",
  synthetic: false,
  asOf: "now",
  before: [100, 400],
  after: [400, 700],
  sources: { rest: {} },
};
function report(delta, host = work) {
  return {
    synthetic: false,
    status: delta === null ? "conflict" : delta === 0 ? "equal" : "different",
    delta,
    unit: "count",
    currency: null,
    scope: "private-store",
    inputs: [{ window: host.before }, { window: host.after }],
    analysis: ["private-analysis"],
  };
}
async function setup(t) {
  const home = await mkdtemp(join(tmpdir(), "hugr-history-"));
  const old = process.env.HOME;
  process.env.HOME = home;
  t.after(async () => {
    if (old === undefined) delete process.env.HOME;
    else process.env.HOME = old;
    await rm(home, { recursive: true, force: true });
  });
  const id = "my_shop";
  const path = join(home, ".hugr-mcp", "query-history", id + ".json");
  const output = [];
  const options = {
    id,
    host: work,
    recipe: { id },
    run: async () => report(5),
    emit: (x) => output.push(x),
  };
  return { id, path, output, options };
}

test("Finite rolling runs use two complete delayed periods and compare deltas with explicit gaps", async (t) => {
  const { id, options, output, path } = await setup(t);
  let clock = 12013;
  const deltas = [5, 8, null, 5];
  await watchQuery(
    {
      ...options,
      count: 4,
      rolling: true,
      intervalSeconds: 300,
      run: async (recipe, host) => report(deltas.shift(), host),
    },
    {
      now: () => clock,
      sleep: async (ms) => {
        assert.equal(ms, 300000);
        clock += ms / 1000;
      },
    },
  );
  assert.deepEqual(output[0].windows, [
    [11280, 11580],
    [11580, 11880],
  ]);
  assert.deepEqual(output[1].windows, [
    [11580, 11880],
    [11880, 12180],
  ]);
  assert.deepEqual(work.before, [100, 400]);
  assert.equal(output[0].comparison.reason, "first_run");
  assert.equal(output[1].comparison.changeInDelta, 3);
  for (const row of output.slice(2)) {
    assert.equal(row.comparison.reason, "insufficient_evidence");
    assert.equal(row.comparison.changeInDelta, undefined);
  }
  const history = await readHistory(id);
  assert.deepEqual(
    history.runs,
    output.map(({ id, ...rest }) => rest),
  );
  assert.equal((await stat(path)).mode & 0o777, 0o600);
  assert.doesNotMatch(await readFile(path, "utf8"), /private-|rest/);
  assert.doesNotMatch(JSON.stringify(output), /private-|profile/);
});

test("Saved fixed checkout questions report per-signal transitions without causal claims", async (t) => {
  const { output, options } = await setup(t);
  const host = {
    ...work,
    version: 2,
    profile: "checkout",
    sources: { latency: {}, failures: {} },
  };
  const run = async (_, h) => ({
    before: h.before,
    after: h.after,
    status: output.length ? "inconclusive" : "coincided",
    synthetic: false,
    checks: [
      { key: "latency", state: "met" },
      { key: "failures", state: output.length ? "unknown" : "met" },
    ],
  });
  await watchQuery({ ...options, host, run });
  await watchQuery({ ...options, host, run });
  assert.deepEqual(output[1].comparison.checks[1], {
    key: "failures",
    from: "met",
    to: "unknown",
  });
  await watchQuery({ ...options, host, run, rolling: true });
  assert.equal(output[2].comparison.reason, "selection_changed");
  await watchQuery({
    ...options,
    host: { ...host, scope: "new" },
    run,
    rolling: true,
  });
  assert.equal(output[3].comparison.reason, "selection_changed");
  await watchQuery({
    ...options,
    host: null,
    run: async () => ({ ...report(10), synthetic: true }),
  });
  assert.equal(output[4].synthetic, true);
  assert.equal(output[4].comparison.reason, "selection_changed");
});

test("Unsupported rolling scope or invalid parameters fail before provider access", async (t) => {
  const { options } = await setup(t);
  const calls = [];
  for (const patch of [
    { id: "../other" },
    { count: 0 },
    { count: 1001 },
    { count: 1.5 },
    { intervalSeconds: 59 },
    { intervalSeconds: 86401 },
    { rolling: true, host: null },
    ...["focus", "payments"].map((profile) => ({
      rolling: true,
      host: { ...work, profile },
    })),
    {
      rolling: true,
      host: {
        ...work,
        version: 2,
        profile: "checkout",
        sources: { revenue: {}, deploy: {} },
      },
    },
  ])
    await assert.rejects(
      watchQuery({ ...options, ...patch, run: () => calls.push(1) }),
      /invalid_config|rolling_unsupported/,
    );
  await assert.rejects(readHistory("../bad"), /invalid_config/);
  assert.deepEqual(calls, []);
});

test("Stop on failure or abort, preserve the last valid result and cap retention", async (t) => {
  const { id, options, output } = await setup(t);
  await watchQuery({ ...options, count: 65 }, { sleep: async () => {} });
  const history = await readHistory(id);
  assert.equal(history.runs.length, 64);
  assert.equal(output.length, 65);
  let runs = 0;
  await assert.rejects(
    watchQuery({
      ...options,
      count: 2,
      run: () => {
        ++runs;
        throw Error("rate_limited");
      },
    }),
    /rate_limited/,
  );
  assert.equal(runs, 1);
  const controller = new AbortController();
  await watchQuery({
    ...options,
    count: 3,
    signal: controller.signal,
    run: () => {
      controller.abort();
      return report(0);
    },
  });
  assert.deepEqual(await readHistory(id), history);
});

test("Malformed, shared, linked and busy files fail closed before any new read", async (t) => {
  const { id, path, options } = await setup(t);
  assert.deepEqual((await readHistory(id)).runs, []);
  let calls = 0;
  const check = async (error) =>
    assert.rejects(watchQuery({ ...options, run: () => ++calls }), error);
  await writeFile(path, "{}", { mode: 0o600 });
  await check(/invalid_history/);
  await writeFile(path, JSON.stringify({ version: 1, id, runs: [] }));
  await chmod(path, 0o644);
  await check(/invalid_history/);
  await unlink(path);
  await symlink(path + ".missing", path);
  await check(/invalid_history/);
  await unlink(path);
  await writeFile(path + ".pending", "");
  await check(/history_busy/);
  assert.equal(calls, 0);
});
