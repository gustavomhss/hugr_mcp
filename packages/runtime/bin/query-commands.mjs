// Terminal-only dispatch. Neither paths nor credentials are MCP arguments.
import { isAbsolute } from "node:path";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createLocalServer } from "../src/server.ts";
import { readResultTextMode } from "../src/result-text.ts";
import { packageName, version } from "./release.mjs";
import { loadFile } from "../providers/files.mjs";
import { interactiveSelection, collectBatch } from "../providers/session.mjs";
import { collectIsolated } from "../providers/isolation.mjs";
import { compositionRegistry, compositionCatalog, checkFixedSources, fixedCompositionRegistry } from "../providers/composition/index.mjs";
import { digest } from "../providers/candidates/01-data/cohort.mjs";
import { snapshot, bindComparison, readDocument } from "../providers/recipes.mjs";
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

async function compose(path, requestPath) {
  const template = compositionCatalog().find(item => item.id === requestPath);
  check(isAbsolute(path) && (requestPath === undefined || template || isAbsolute(requestPath)));
  const request = template ? { template: template.id }
    : requestPath === undefined ? undefined : await readDocument(requestPath);
  check(requestPath === undefined || (request && typeof request === "object" && !Array.isArray(request)));
  const { config, isolateProviders, refreshSeconds } = interactiveSelection(await loadFile(path));
  // All steps must see the same startup snapshot, even for a long session.
  if (refreshSeconds) throw Error("fixed_snapshot_required");
  if (request) checkFixedSources(request, config.sources);
  const batch = await (isolateProviders ? collectIsolated : collectBatch)(config);
  if (!batch.registry.size || batch.seeded?.length) throw Error("incomplete_selection");
  if (request) return serve(await fixedCompositionRegistry(batch.registry, request),
    "A fixed, host-selected Smart Query. Check missing evidence and alignment before interpreting the result.");
  return serve(compositionRegistry(batch.registry),
    "Use smart_query_catalog to inspect the selected snapshot. Validate before running. Check evidence and gaps before drawing conclusions.");
}

let reports;
async function savedTool(recipe, host) {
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
      return print((await listProfiles()).map(({ recipe, live }) => ({ id: recipe.id, live })));
    return print({
      studio: templates.map(item => ({ id: item.id, title: item.title, description: item.description, recipe: recipeFor(item) })),
      compositions: compositionCatalog(),
    });
  }
  if (flag === "--compose") {
    check(args.length === 2 || args.length === 3);
    return compose(id, arg);
  }
  check(typeof id === "string" && /^[a-z][a-z0-9_]{0,31}$/.test(id));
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
  const { recipe, host } = profile;
  check(recipe.id === id);
  if (flag === "--query-run") return print(await run(recipe, host));
  if (flag === "--query-serve") {
    if (arg && arg !== fingerprint(profile)) throw Error("profile_changed");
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
    "scope_mismatch", "storage", "rolling_unsupported", "history_busy", "invalid_report", "invalid_history"]);
  const code = [error?.code, error?.message].find(value => known.has(value)) ?? "invalid_setup";
  return "Smart Query failed (" + code + "). Check --help, --query-list, the host selection and read-only environment.\n";
}
