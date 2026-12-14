// Host-controlled demand sessions have no startup collection. Every plan gets
// a one-use receipt scoped to this process. No paths or provider options on MCP.
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { defineObservationTool } from "../../src/observation-tool.ts";
import { collectBatch, interactiveSelection } from "../session.mjs";
import { tasks } from "../tasks/index.mjs";
import { CollectionFailure } from "../transport.mjs";
import { reviewRequiredFields } from "./review.mjs";
import { diagnosticContracts, diagnosticFields } from "./contracts.mjs";
import {
  allCompositions, collectionRequirements, compositionFindings, compositionRequest, executeOnDemand,
} from "./index.mjs";

const id = z.string().max(100);
const hex = z.string().regex(/^[a-f0-9]{64}$/);
const limit = z.int().min(0).max(192);
const planReport = z.strictObject({
  templatePlan: compositionRequest.shape.plan,
  planSha256: hex, order: z.array(id).min(2).max(6),
  requiredReviews: z.array(z.strictObject({ id, anchors: z.array(id) })).max(6),
  missingReviews: z.array(id).max(6),
  missing: z.array(id).max(6), providerSources: z.array(id).max(6),
  maxProviderReads: limit, remainingReads: limit, price: z.null(),
  ready: z.boolean(), receipt: hex.optional(), expiresAt: z.int().optional(),
});
const suggestion = z.strictObject({
  template: id, question: z.string(), scope: z.string(),
  sources: z.array(id).max(6), missing: z.array(id).max(6),
});
const goalSchema = z.string().trim().min(1).max(240);
const stopWords = new Set("the was are why and any for did with how which has what from this que com uma por para das dos".split(" "));
function tokens(text) {
  return [...new Set(text.toLowerCase().split(/[^a-z0-9]+/).filter(t => t.length >= 3 && !stopWords.has(t)))];
}

export function demandSelection(raw) {
  const { config, isolateProviders, refreshSeconds } = interactiveSelection(raw);
  // Automatic checkpoint mutations and silently dropped sources would change
  // the meaning of the plan. Use the snapshot commands for those selections.
  if (config.history || isolateProviders || refreshSeconds ||
      config.sources.some(({ id }) => !diagnosticContracts().has(id))) throw Error("invalid_config");
  return config;
}

function remote(source) {
  const task = tasks.get(source.id);
  if (!task) return true;
  if (!task.kindFor) return task.kind !== "local";
  if (source.evidence || source.artifacts || source.migrations) return true;
  const parsed = task.config.safeParse(source.options);
  return !parsed.success || task.kindFor(parsed.data) !== "local";
}

export function planner(raw, maxReads = 64, deps = {}) {
  const config = demandSelection(raw);
  let remaining = limit.parse(maxReads);
  const selected = new Map(config.sources.map(s => [s.id, s]));
  const clock = () => Math.floor((deps.clock ?? Date.now)() / 1000);
  const pending = new Map();
  let busy = false;

  function suggest(goal) {
    const terms = goal !== undefined ? tokens(goalSchema.parse(goal)) : [];
    const matches = [];
    for (const { id: template, question, scope, plan } of allCompositions()) {
      const sources = plan.steps.map(s => s.id);
      const missing = sources.filter(k => !selected.has(k));
      const primary = tokens(template + " " + question);
      const context = tokens(scope + " " + sources.join(" "));
      const score = terms.reduce((n, word) =>
        n + (primary.includes(word) ? 3 : context.includes(word) ? 1 : 0), 0);
      if (goal !== undefined ? !score : missing.length) continue;
      matches.push({ score, item: { template, question, scope, sources, missing } });
    }
    matches.sort((a, b) => Number(!!a.item.missing.length) - Number(!!b.item.missing.length)
      || b.score - a.score || a.item.missing.length - b.item.missing.length
      || a.item.template.localeCompare(b.item.template));
    return {
      selected: [...selected.keys()].sort(), remainingReads: remaining,
      total: matches.length, candidates: matches.slice(0, 8).map(m => m.item),
    };
  }

  function plan(request, issue = false) {
    const { order, planSha256, plan: resolved } = collectionRequirements(request);
    const missing = order.filter(key => !selected.has(key));
    const providerSources = order.filter(key => selected.has(key) && remote(selected.get(key)));
    const requiredReviews = resolved.linked ? order.map(id => ({ id, anchors: reviewRequiredFields(id) })) : [];
    const missingReviews = requiredReviews.filter(({ id, anchors }) => {
      const review = selected.get(id)?.review;
      return !review || !anchors.length || anchors.length !== Object.keys(review.anchors).length ||
        anchors.some(k => !Object.hasOwn(review.anchors, k));
    }).map(({ id }) => id);
    const ready = !missingReviews.length && !missing.length && (!providerSources.length || remaining > 0);
    const report = { planSha256, order, missing, requiredReviews, missingReviews, providerSources, remainingReads: remaining,
      ...(request.template && { templatePlan: resolved }),
      maxProviderReads: Math.min(remaining, providerSources.length * 32), price: null, ready };
    if (issue && ready) {
      const expiresAt = clock() + 300, receipt = randomBytes(32).toString("hex");
      if (pending.size >= 8) pending.delete(pending.keys().next().value);
      pending.set(receipt, { request: structuredClone(request), expiresAt, cap: report.maxProviderReads });
      Object.assign(report, { receipt, expiresAt });
    }
    return planReport.parse(report);
  }

  async function execute(receipt, signal = new AbortController().signal) {
    const job = pending.get(receipt);
    if (!job || clock() >= job.expiresAt) throw Error("plan_required");
    if (busy) throw Error("busy");
    pending.delete(receipt);
    if (job.cap && !remaining) throw new CollectionFailure("read_limit");
    busy = true;
    const before = remaining;
    const collected = [];
    const reserveRead = () => {
      if (!remaining || before - remaining >= job.cap) throw new CollectionFailure("read_limit");
      remaining--;
    };
    try {
      const result = await executeOnDemand(job.request, async (key) => {
        signal.throwIfAborted();
        const source = selected.get(key);
        if (!source || collected.includes(key)) throw Error("invalid_config");
        const batch = await collectBatch({ ...config, sources: [source] }, { ...deps, signal, reserveRead });
        const tool = batch.registry.values().next().value;
        if (tool?.id !== key) throw Error("incomplete_selection");
        collected.push(key);
        return tool;
      }, signal);
      return { result, collected, providerReads: before - remaining, remainingReads: remaining };
    } finally {
      busy = false;
    }
  }

  function fields(key) {
    if (!selected.has(key)) throw Error("source_not_selected");
    return { id: key, ...diagnosticFields([key])[key] };
  }
  return { suggest, plan, execute, fields };
}

export function demandRegistry(raw, maxReads, deps) {
  const api = planner(raw, maxReads, deps);
  const tools = new Map();
  function add(name, description, input, findings, run) {
    tools.set(name, defineObservationTool({ id: "composition/" + name, name, description, input, findings, run }));
  }
  add("smart_query_suggest", "Rank questions by English keywords and selected sources. Omit goal for available plans. No reads.",
    z.strictObject({ goal: goalSchema.optional() }),
    z.strictObject({ selected: z.array(id).max(38), remainingReads: limit, total: z.int(), candidates: z.array(suggestion).max(8) }),
    ({ goal }) => api.suggest(goal));
  const fields = z.record(z.string(), z.string());
  add("smart_query_fields", "List the unbound answer fields and argument types of a selected diagnostic. Host restrictions apply at execution.",
    z.strictObject({ id }), z.strictObject({ id, fields, args: fields }), ({ id }) => api.fields(id));
  add("smart_query_plan", "Resolve a template or validate a custom plan. Check sources and read ceilings before executing. No provider calls. Price is unknown. Receipts expire after five minutes.",
    compositionRequest, planReport, request => api.plan(request, true));
  add("smart_query_execute", "Consume one plan receipt and collect only eligible sources. Read-only provider calls may incur charges.",
    z.strictObject({ receipt: hex }),
    z.strictObject({ result: compositionFindings, collected: z.array(id).max(6), providerReads: limit, remainingReads: limit }),
    ({ receipt }, signal) => api.execute(receipt, signal));
  return tools;
}
