// Terminal-only dispatch. Neither paths nor credentials are MCP arguments.
import { z } from "zod";
import { dirname, isAbsolute } from "node:path";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createLocalServer } from "../src/server.ts";
import { readResultTextMode } from "../src/result-text.ts";
import { packageName, version } from "./release.mjs";
import { loadFile } from "../providers/files.mjs";
import { interactiveSelection, collectBatch } from "../providers/session.mjs";
import { collectIsolated } from "../providers/isolation.mjs";
import { compositionRegistry, allCompositions, compositionFindings, checkFixedSources, fixedCompositionRegistry, savedQueryDescription } from "../providers/composition/index.mjs";
import {
  analysisCatalog, analysisExample, analysisPlan, analysisReport, analysisSchema, analysisTool, readAnalysisFile,
} from "../providers/composition/analysis.mjs";
import { collectRollout, rolloutPlan } from "../providers/composition/analysis-collection.mjs";
import { planner, demandRegistry, demandSelection } from "../providers/composition/planner.mjs";
import { questionCatalog, readQuestion } from "../studio/questions.mjs";
import { defineObservationTool } from "../src/observation-tool.ts";
import { digest } from "../providers/candidates/01-data/cohort.mjs";
import { semanticCatalog, bindSemantic, assertSemanticResult } from "../providers/composition/semantic.mjs";
import { snapshot, planRecipe, bindComparison, readDocument } from "../providers/recipes.mjs";
import { bindCheckout } from "../providers/recipe-checkout.mjs";
import { readHistory, watchQuery } from "../providers/query-history.mjs";
import { templates, recipeFor } from "../studio/model.mjs";
import { loadProfile, listProfiles, fingerprint } from "../studio/profiles.mjs";

const print = value => process.stdout.write(JSON.stringify(value) + "\n");
const check = valid => { if (!valid) throw Error("invalid_setup"); };

async function serve(tools, instructions) {
  const server = createLocalServer(tools, {
    serverInfo: { name: packageName, version },
    instructions,
    textMode: readResultTextMode(process.env.HUGR_MCP_TEXT_MODE),
  });
  await server.connect(new StdioServerTransport());
}

async function requestFor(value, allowSemantic = false) {
  if (isAbsolute(value)) {
    const raw = await readDocument(value);
    if (!raw?.kind) return raw;
    const question = readQuestion(JSON.stringify(raw));
    if (allowSemantic && question.kind === "semantic") return question;
    check(question.kind === "composition");
    return { plan: question.plan };
  }
  check(allCompositions().some(item => item.id === value));
  return { template: value };
}

async function compose(path, requestPath, withDetails) {
  check(isAbsolute(path));
  if (requestPath === "rollout_exposure") {
    check(!withDetails);
    return serveAnalysis(await collectRollout(await readAnalysisFile(path)));
  }
  const request = requestPath === undefined ? undefined : await requestFor(requestPath);
  check(requestPath === undefined || (request && typeof request === "object" && !Array.isArray(request)));
  const { config, isolateProviders, refreshSeconds } = interactiveSelection(await loadFile(path));
  // All steps must see the same startup snapshot, even for a long session.
  if (refreshSeconds) throw Error("fixed_snapshot_required");
  if (request) checkFixedSources(request, config.sources);
  const batch = await (isolateProviders ? collectIsolated : collectBatch)(config);
  if (!batch.registry.size || batch.seeded?.length) throw Error("incomplete_selection");
  if (request) return serve(fixedCompositionRegistry(batch.registry, request, { withDetails }),
    "A fixed, host-selected Smart Query. Check missing evidence and alignment before interpreting the result.");
  return serve(compositionRegistry(batch.registry),
    "Use smart_query_catalog to inspect the selected snapshot. Validate before running. Check evidence and gaps before drawing conclusions.");
}

function serveAnalysis(tool) {
  return serve(new Map([[tool.descriptor.name, tool]]),
    "One fixed Smart Query. Check coverage, row references and limitations before interpreting the outcome.");
}

let reports;
async function savedTool(recipe, host) {
  if (recipe.kind === "composition") {
    // The browser never passes selection contents. A host operator chooses
    // the absolute selection file when launching the copied configuration.
    const api = planner(host, 192);
    const preview = api.plan({ plan: recipe.plan }, true);
    if (!preview.ready) throw Error("incomplete_selection");
    const { result } = await api.execute(preview.receipt);
    return defineObservationTool({
      id: "recipes/" + recipe.id, name: "sq_" + recipe.id,
      input: z.strictObject({}), findings: compositionFindings,
      description: "Read-only startup snapshot. " + savedQueryDescription({ plan: recipe.plan }),
      run: async () => result,
    });
  }
  if (host !== null) return snapshot(recipe, host, undefined, {});
  reports ??= typeof HUGR_PACKAGED_STUDIO !== "undefined" && HUGR_PACKAGED_STUDIO
    ? JSON.parse(HUGR_DEMO_REPORTS)
    : await (await import("../studio/reports.mjs")).demoReports();
  // IDs are user-selected. Match the complete question independently of its name.
  const sample = reports[digest({ ...recipe, id: "demo" })];
  check(sample?.synthetic === true);
  const bind = recipe.version === 2 ? bindCheckout : bindComparison;
  return bind(recipe, { ...sample, recipeSha256: digest(recipe) });
}

async function run(recipe, host) {
  const tool = await savedTool(recipe, host);
  const response = await tool.invoke({}, new AbortController().signal);
  if (response.isError) throw Error("invalid_report");
  return response.structuredContent.findings;
}

export async function queryCommand(args) {
  const [flag, id, arg, count, mode] = args;
  if (flag === "--query-catalog" || flag === "--query-list") {
    check(args.length === 1);
    if (flag === "--query-list")
      return print((await listProfiles()).map(({ recipe, live }) => recipe.kind === "composition"
        ? { id: recipe.id, kind: recipe.kind, requiresSelection: true } : { id: recipe.id, live }));
    return print({
      studio: templates.map(item => ({ id: item.id, title: item.title, description: item.description, recipe: recipeFor(item) })),
      semantic: semanticCatalog(),
      analyses: analysisCatalog(),
      compositions: allCompositions(),
      questions: questionCatalog(),
    });
  }
  if (flag === "--query-schema" || flag === "--query-example") {
    check(args.length === 2);
    return print(flag === "--query-schema" ? analysisSchema(id) : analysisExample(id));
  }
  if (flag === "--query-demo" && analysisCatalog().some(entry => entry.id === id)) {
    check(args.length === 2);
    return print(await analysisReport(await analysisTool(analysisExample(id), { mode: "demo" })));
  }
  if (flag === "--query-serve" && isAbsolute(id ?? "")) {
    check(args.length === 2 || (args.length === 3 && /^[a-f0-9]{64}$/.test(arg)));
    return serveAnalysis(await analysisTool(await readAnalysisFile(id), { pin: arg }));
  }
  if (flag === "--query-plan" && args.length === 2) {
    check(isAbsolute(id));
    return print(analysisPlan(await readAnalysisFile(id)));
  }
  if (flag === "--query-plan" && arg === "rollout_exposure") {
    check(args.length === 3 && isAbsolute(id));
    return print(rolloutPlan(await readAnalysisFile(id)));
  }
  if (flag === "--query-plan" || flag === "--query-suggest" || flag === "--compose-demand") {
    check(isAbsolute(id) && (args.length === 3 || (args.length === 2 && flag !== "--query-plan")));
    const selection = await loadFile(id);
    if (flag === "--query-suggest") return print(planner(selection).suggest(arg));
    if (flag === "--query-plan") {
      const request = await requestFor(arg, true);
      if (request.kind === "semantic") {
        const host = bindSemantic(request, selection);
        return print(planRecipe(request.recipe, host).summary);
      }
      return print(planner(selection).plan(request));
    }
    check(arg === undefined || (/^(0|[1-9][0-9]{0,2})$/.test(arg) && Number(arg) <= 192));
    return serve(demandRegistry(selection, arg === undefined ? 64 : Number(arg)),
      "Suggest and plan without provider reads. Explain sources and limits. Only execute a reviewed request within the host's authorized scope. Receipts are single use.");
  }
  if (flag === "--query-execute" && id === "rollout_exposure") {
    check(args.length === 3 && isAbsolute(arg));
    return print(await analysisReport(await collectRollout(await readAnalysisFile(arg))));
  }
  if (flag === "--query-execute") {
    check((args.length === 2 || args.length === 3) && isAbsolute(id) && (arg === undefined || isAbsolute(arg)));
    const raw = await readAnalysisFile(id, true);
    if (Object.hasOwn(raw ?? {}, "analysis")) {
      const selection = arg === undefined ? undefined : await readAnalysisFile(arg);
      return print(await analysisReport(await analysisTool(raw, { selection })));
    }
    const question = readQuestion(JSON.stringify(raw));
    if (question.kind === "semantic") {
      check(arg !== undefined);
      const host = bindSemantic(question, await loadFile(arg));
      const live = host.asOf === "now";
      const tool = await snapshot(question.recipe, host, live ? undefined : dirname(arg), live ? {} : undefined);
      const response = await tool.invoke({}, new AbortController().signal);
      if (response.isError) throw Error("invalid_report");
      const findings = response.structuredContent.findings;
      const { summary } = planRecipe(question.recipe, host, findings.collection?.asOf);
      return print(assertSemanticResult(question, host, findings, summary));
    }
    if (question.kind === "recipe") {
      const host = arg === undefined ? null : await loadFile(arg);
      check(arg === undefined || host?.asOf === "now");
      return print(await run(question.recipe, host));
    }
    check(arg !== undefined);
    return print(await run(question, demandSelection(await loadFile(arg))));
  }
  if (flag === "--compose") {
    check(args.length === 2 || args.length === 3 || (args.length === 4 && count === "--with-details"));
    return compose(id, arg, count === "--with-details");
  }
  check(typeof id === "string" && /^[a-z][a-z0-9_]{0,31}$/.test(id));
  // An extra path is legal only for saved diagnostic plans.
  let selectionPath;
  if ((flag === "--query-watch" && args.length === 5 && isAbsolute(mode)) ||
      (flag === "--query-serve" && args.length === 4 && isAbsolute(count)) ||
      (flag === "--query-run" && args.length === 3 && isAbsolute(arg))) {
    selectionPath = args.at(-1);
    args = args.slice(0, -1);
  }
  if (flag === "--query-watch") {
    check((args.length === 4 || (args.length === 5 && mode === "--rolling")) &&
      /^[1-9]\d{0,4}$/.test(arg) && Number(arg) >= 60 && Number(arg) <= 86400 &&
      /^[1-9]\d{0,3}$/.test(count) && Number(count) <= 1000);
  } else {
    check(["--query-history", "--query-run", "--query-serve", "--query-demo"].includes(flag));
    check(args.length === 2 || (flag === "--query-serve" && args.length === 3 && /^[a-f0-9]{64}$/.test(arg)));
  }
  if (flag === "--query-history") return print(await readHistory(id));
  if (flag === "--query-demo") {
    const item = templates.find(entry => entry.id === id);
    check(item);
    return print(await run(recipeFor(item), null));
  }
  const profile = await loadProfile(id);
  const { recipe } = profile;
  check(recipe.id === id && (recipe.kind === "composition") === !!selectionPath);
  if (flag === "--query-serve" && arg && arg !== fingerprint(profile)) throw Error("profile_changed");
  const host = selectionPath ? demandSelection(await loadFile(selectionPath)) : profile.host;
  if (flag === "--query-run") return print(await run(recipe, host));
  if (flag === "--query-serve") {
    const tool = await savedTool(recipe, host);
    return serve(new Map([[tool.descriptor.name, tool]]), host === null
      ? "Synthetic Studio example. No provider access."
      : "Read-only Smart Query. Startup snapshot. Review the window and evidence before interpreting the result.");
  }
  const controller = new AbortController();
  const stop = () => controller.abort();
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  try {
    await watchQuery({ id, recipe, host, run, emit: print, intervalSeconds: Number(arg),
      count: Number(count), rolling: mode === "--rolling", signal: controller.signal });
  } finally {
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
  }
}

export function queryError(error) {
  const known = new Set(["invalid_config", "invalid_host", "invalid_window", "invalid_profile",
    "invalid_recipe", "profile_changed", "profile_not_found", "not_configured", "access_denied",
    "rate_limited", "timeout", "incomplete_evidence", "incomplete_selection", "fixed_snapshot_required",
    "scope_mismatch", "read_limit", "plan_required", "storage", "rolling_unsupported", "history_busy", "invalid_report", "invalid_history"]);
  const code = [error?.code, error?.message].find(value => known.has(value)) ?? "invalid_setup";
  return "Smart Query failed (" + code + "). Check --help, --query-list, the host selection and read-only environment.\n";
}
