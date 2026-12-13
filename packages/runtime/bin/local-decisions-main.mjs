// Shared execution path for the checkout launcher and the experimental bundle.
import { loadFile, migrationManifest } from "../providers/files.mjs";
import { packageName, version } from "./release.mjs";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

async function migrations(dir, revision, historyPath) {
  const manifest = await migrationManifest(dir, revision);
  const history = await loadFile(historyPath);
  return { version: 1, sources: [{ id: "supabase/schema_deploy_gate", data: { manifest, history } }] };
}

async function providerSession(remote, path) {
  const { config, isolateProviders, refreshSeconds } = remote.interactiveSelection(await loadFile(path));
  const collect = isolateProviders ? (await import("../providers/isolation.mjs")).collectIsolated : remote.collectBatch;
  const batch = await collect(config);
  if (refreshSeconds) {
    const { refreshingRegistry } = await import("../providers/refresh.mjs");
    // Keep the original selection even if the operator subsequently edits the file.
    const reload = async () => (await collect(config)).registry;
    batch.registry = refreshingRegistry(batch.registry, reload, refreshSeconds);
  }
  return batch;
}

async function demo(bindDecisions) {
  const registry = bindDecisions(await loadFile(new URL("../examples/refunds.source.json", import.meta.url)));
  for (const tool of registry.values()) {
    tool.descriptor.description = "Synthetic demo. No Stripe access. " + tool.descriptor.description;
  }
  return registry;
}

export async function runLocalDecisions(loadRuntime = async () => {}) {
  const args = process.argv.slice(2);
  const investigation = ["--investigation-plan", "--investigate"].includes(args[0]);
  const upgrade = args[0] === "--upgrade-plan";
  const provider = upgrade || investigation || ["--preflight", "--replay", "--providers", "--provider-schemas", "--collect-once", "--evidence-templates"].includes(args[0]);
  let providerError;
  try {
    const fromSql = args[0] === "--migrations";
    const needsPath = args[0] === "--init" || (provider && args[0] !== "--provider-schemas");
    if (args.length !== (fromSql ? 4 : needsPath ? 2 : 1) && !(upgrade && args.length === 3)) throw Error();
    if (args[0] === "--version") {
      process.stdout.write(version + "\n");
      return;
    }
    if (args[0] === "--help") {
      process.stdout.write(`HuGR MCP operational diagnostics
  --version                      Print the installed release version
  --investigation-plan /path/case.json  Preview scoped questions without API calls
  --investigate /path/case.json         Serve only cross-provider investigations
  --demo                         Serve a synthetic Stripe refund example over stdio
  --init /path/selection.json    Create a private selection with the setup wizard
  --provider-schemas             Print provider input schemas
  --preflight /path/selection.json  Validate configuration without API calls
  --providers /path/selection.json  Serve the selected diagnostics over stdio
  --schemas                      Print local input schemas
  --migrations DIR REVISION HISTORY_PATH    Compare Supabase migrations with local history
  /path/sources.json             Analyze your own local records over stdio
  --evidence-templates /path/selection.json  Print evidence templates
  --collect-once /path/selection.json        Run one collection
  --replay /path/selection.json              Serve a saved encrypted batch
  --upgrade-plan /path/selection.json [NEW_ABSOLUTE_DIR]
       Inspect saved answers offline and optionally prepare a separate selection
`);
      return;
    }
    await loadRuntime();
    if (args[0] === "--init") {
      const { configure } = await import("./configure.mjs");
      if (!await configure(args[1])) process.exitCode = 1;
      return;
    }
    const { bindDecisions, sourceSchemas } = await import("../src/candidates/operational-decisions.ts");
    const remote = provider ? await import("../providers/session.mjs") : null;
    if (provider) providerError = (await import("../providers/transport.mjs")).CollectionFailure;
    const cases = investigation ? await import("../providers/investigations.mjs") : null;
    if (upgrade) {
      const plan = await remote.upgradePlan(await loadFile(args[1]), args[2]);
      process.stdout.write(JSON.stringify(plan) + "\n");
    } else if (args[0] === "--investigation-plan") {
      const plan = await cases.investigationPlan(await loadFile(args[1]));
      process.stdout.write(JSON.stringify(plan, null, 2) + "\n");
    } else if (args[0] === "--schemas" || args[0] === "--provider-schemas") {
      process.stdout.write(JSON.stringify(provider ? remote.providerSchemas() : sourceSchemas(), null, 2) + "\n");
    } else if (args[0] === "--preflight") {
      const { config } = remote.interactiveSelection(await loadFile(args[1]));
      const status = await remote.preflight(config);
      process.stdout.write(JSON.stringify(status) + "\n");
    } else if (args[0] === "--evidence-templates") {
      const templates = remote.evidenceTemplates(await loadFile(args[1]));
      process.stdout.write(JSON.stringify(templates, null, 2) + "\n");
    } else if (args[0] === "--collect-once") {
      const { registry, seeded } = await remote.collectBatch(await loadFile(args[1]));
      const ready = [...registry.values()].map(tool => tool.id).sort();
      process.stdout.write(JSON.stringify({ ready, seeded }) + "\n");
    } else {
      const { createLocalServer } = await import("../src/server.ts");
      const { readResultTextMode } = await import("../src/result-text.ts");
      const batch = cases ? { registry: await cases.investigate(await loadFile(args[1])) }
        : args[0] === "--replay" ? await remote.replayBatch(await loadFile(args[1]))
        : provider ? await providerSession(remote, args[1]) : null;
      if (batch?.seeded?.length) {
        process.stderr.write("Baseline only. Collect again later for " + batch.seeded.join(", ") + ".\n");
      }
      const tools = batch?.registry ?? (args[0] === "--demo" ? await demo(bindDecisions)
        : bindDecisions(fromSql ? await migrations(args[1], args[2], args[3]) : await loadFile(args[0])));
      const server = createLocalServer(tools, {
        serverInfo: { name: packageName, version },
        textMode: readResultTextMode(process.env.HUGR_MCP_TEXT_MODE),
      });
      await server.connect(new StdioServerTransport());
    }
  } catch (error) {
    if (provider) {
      const reason = providerError && error instanceof providerError
        ? [error.id, error.code].filter(Boolean).join(" ") : "invalid_setup";
      let hint = "See --provider-schemas.";
      if (args[0] === "--replay" && ["snapshot_invalid", "snapshot_expired", "snapshot_unseeded"].includes(error?.code))
        hint = "Use --upgrade-plan with the original selection.";
      if (upgrade && error?.code === "upgrade_destination")
        hint = "Choose a new absolute directory under an existing private directory.";
      process.stderr.write("Provider decisions failed to start (" + reason + "). " + hint + "\n");
    } else process.stderr.write("Local decisions failed to start. Check the runtime installation and the version 1 source file (maximum 1 MiB). Use --schemas for data formats.\n");
    process.exitCode = 1;
  }
}
