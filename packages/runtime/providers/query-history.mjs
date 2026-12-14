// Operator-only, finite recurrence. Persist a closed projection of each
// decision, never a provider response, an order mapping or a host selection.
import { join } from "node:path";
import { open, rename, unlink } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";
import { z } from "zod";
import { privateDirectory, fingerprint } from "../studio/profiles.mjs";
import { loadBytes } from "./files.mjs";
import { parseUniqueJSON } from "./candidates/01-data/json.mjs";
import { need } from "./candidates/01-data/composer.mjs";

const limit = 64;
const idSchema = z
  .string()
  .regex(/^[a-z][a-z0-9_]{0,31}$/)
  .refine((id) => id !== "constructor" && id !== "prototype");
const range = z.tuple([z.int().nonnegative(), z.int().nonnegative()]);
const decision = z
  .strictObject({
    status: z.enum(["equal", "different", "conflict", "inconclusive"]),
    unit: z.enum(["count", "minor", "microcurrency"]),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .nullable(),
    delta: z.int().nullable(),
  })
  .refine(
    (x) =>
      (x.delta === null) === ["inconclusive", "conflict"].includes(x.status),
  );
const overlap = z.strictObject({
  status: z.enum(["coincided", "not_coincident", "inconclusive"]),
  checks: z
    .array(
      z.strictObject({
        key: z.enum(["deploy", "latency", "failures", "revenue"]),
        state: z.enum(["met", "not_met", "unknown"]),
      }),
    )
    .min(2)
    .max(4),
});
const composition = z.strictObject({
  status: z.enum(["observed", "not_observed", "inconclusive"]),
  planSha256: z.string().regex(/^[a-f0-9]{64}$/),
});
const record = z.strictObject({
  profile: z.string().regex(/^[0-9a-f]{64}$/),
  recordedAt: z.int().nonnegative(),
  synthetic: z.boolean(),
  rolling: z.boolean(),
  windows: z.array(range).max(2),
  result: z.union([decision, overlap]),
});
const compositionRecord = record.extend({
  synthetic: z.null(),
  rolling: z.literal(false),
  windows: z.tuple([]),
  result: composition,
});
const archive = z.strictObject({
  version: z.literal(1),
  id: idSchema,
  runs: z.array(z.union([record, compositionRecord])).max(limit),
});

async function historyPath(id) {
  need(idSchema.safeParse(id).success, "invalid_config");
  return join(await privateDirectory("query-history"), id + ".json");
}

async function read(path, id) {
  try {
    const bytes = await loadBytes(path, 65536, true);
    const result = archive.parse(
      parseUniqueJSON(new TextDecoder("utf-8", { fatal: true }).decode(bytes)),
    );
    need(result.id === id);
    return result.runs;
  } catch (e) {
    if (e?.code === "ENOENT") return [];
    throw Error("invalid_history");
  }
}

function compare(previous, current) {
  if (!previous) return { reason: "first_run" };
  if (
    previous.profile !== current.profile ||
    previous.rolling !== current.rolling ||
    previous.synthetic !== current.synthetic
  )
    return { reason: "selection_changed" };
  const from = previous.result,
    to = current.result;
  const status = { from: from.status, to: to.status };
  if (from.planSha256 || to.planSha256)
    return from.planSha256 === to.planSha256 ? { status } : { reason: "selection_changed" };
  if (from.checks && to.checks) {
    return {
      status,
      checks: to.checks.map(({ key, state }) => ({
        key,
        from: from.checks.find((c) => c.key === key)?.state ?? "unknown",
        to: state,
      })),
    };
  }
  if (
    from.checks ||
    to.checks ||
    from.unit !== to.unit ||
    from.currency !== to.currency
  )
    return { reason: "incompatible_results" };
  if (from.delta === null || to.delta === null)
    return { status, reason: "insufficient_evidence" };
  const change = to.delta - from.delta;
  if (!Number.isSafeInteger(change)) return { status, reason: "out_of_range" };
  return {
    status,
    changeInDelta: change,
    unit: to.unit,
    currency: to.currency,
  };
}

function display(runs, i) {
  const { profile, ...current } = runs[i];
  return { ...current, comparison: compare(runs[i - 1], runs[i]) };
}

export async function readHistory(id) {
  const runs = await read(await historyPath(id), id);
  return { version: 1, id, runs: runs.map((_, i) => display(runs, i)) };
}

// Never shift a fixed order population, deployment list or pinned cost export
// to a new period. Require explicit opt-in for fresh windowed observations.
function moveWindow(host, now) {
  const sources = Object.keys(host?.sources ?? {});
  const work =
    host?.version === 1 &&
    !host.profile &&
    sources.every((k) => ["rest", "graphql"].includes(k));
  const health =
    host?.version === 2 &&
    host.profile === "checkout" &&
    sources.length === 2 &&
    sources.includes("latency") &&
    sources.includes("failures");
  need(
    host?.asOf === "now" &&
      host.synthetic === false &&
      sources.length &&
      (work || health),
    "rolling_unsupported",
  );
  const width = host.after[1] - host.after[0];
  need(
    Number.isSafeInteger(width) &&
      width > 0 &&
      host.before[1] === host.after[0] &&
      host.before[1] - host.before[0] === width,
    "invalid_window",
  );
  const end = Math.floor(now / 60) * 60 - 120;
  return {
    ...host,
    before: [end - 2 * width, end - width],
    after: [end - width, end],
  };
}

function project(profile, rolling, selected, findings, recordedAt) {
  if (findings.planSha256 && findings.outcome) {
    need(!rolling && selected !== null, "invalid_report");
    // The host may combine local and API records. No time comparability or
    // numeric delta is inferred across runs of an arbitrary composition.
    return compositionRecord.parse({
      profile, recordedAt, synthetic: null, rolling, windows: [],
      result: { status: findings.outcome, planSha256: findings.planSha256 },
    });
  }
  const { status, checks, delta, currency, unit, synthetic } = findings;
  need(synthetic === (selected === null), "invalid_report");
  const windows = checks
    ? [findings.before, findings.after]
    : [
        ...new Map(
          findings.inputs.map((i) => [i.window.join(), i.window]),
        ).values(),
      ].sort((a, b) => a[0] - b[0]);
  const result = checks
    ? { status, checks: checks.map(({ key, state }) => ({ key, state })) }
    : { status, delta, currency, unit };
  const parsed = record.safeParse({
    profile,
    recordedAt,
    synthetic,
    rolling,
    windows,
    result,
  });
  need(parsed.success, "invalid_report");
  return parsed.data;
}

export async function watchQuery(
  {
    id,
    recipe,
    host,
    run,
    emit,
    intervalSeconds = 60,
    count = 1,
    rolling = false,
    signal,
  },
  { now = () => Math.floor(Date.now() / 1000), sleep = wait } = {},
) {
  need(
    recipe.id === id &&
      typeof rolling === "boolean" &&
      Number.isSafeInteger(intervalSeconds) &&
      intervalSeconds >= 60 &&
      intervalSeconds <= 86400 &&
      Number.isSafeInteger(count) &&
      count >= 1 &&
      count <= 1000,
    "invalid_config",
  );
  const profile = fingerprint({ recipe, host });
  const path = await historyPath(id);
  for (let i = 0; i < count; i++) {
    if (i) {
      try {
        await sleep(intervalSeconds * 1000, undefined, { signal });
      } catch (e) {
        if (signal?.aborted && e.name === "AbortError") return;
        throw e;
      }
    }
    if (signal?.aborted) return;
    const selected = rolling ? moveWindow(host, now()) : host;
    // Use the unpublished file itself as the lock. Readers see the last
    // committed history while a run is in progress, even on collection error.
    const temp = path + ".pending";
    const file = await open(temp, "wx", 0o600).catch((e) => {
      throw Error(e.code === "EEXIST" ? "history_busy" : "invalid_history");
    });
    let published = false;
    try {
      const runs = await read(path, id);
      if (signal?.aborted) return;
      const findings = await run(recipe, selected);
      if (signal?.aborted) return;
      const item = project(profile, rolling, selected, findings, now());
      runs.push(item);
      if (runs.length > limit) runs.shift();
      const text = JSON.stringify({ version: 1, id, runs });
      need(Buffer.byteLength(text) <= 65536, "invalid_history");
      await file.writeFile(text);
      await file.sync();
      await rename(temp, path);
      published = true;
      await emit({ id, ...display(runs, runs.length - 1) });
    } finally {
      await file.close();
      if (!published) await unlink(temp);
    }
  }
}
