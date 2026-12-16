// Shared execution path for the checkout launcher and the release bundle.
import { isAbsolute } from "node:path";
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

function recoveryHint(flag, code) {
  if (flag === "--replay" && ["snapshot_invalid", "snapshot_expired", "snapshot_unseeded"].includes(code))
    return "Use --upgrade-plan with the original selection.";
  if (flag === "--upgrade-plan" && code === "upgrade_destination")
    return "Choose a new absolute directory under an existing private directory.";
  if (code === "not_configured")
    return "Check the read-only credentials in the MCP host environment. AWS also needs AWS CLI v2 on PATH.";
  if (code === "access_denied" || code === "scope_mismatch")
    return "Verify the authorized account, region and read permissions before reconnecting.";
  if ((flag === "--investigate" || flag === "--investigation-plan") && ["invalid_setup", "invalid_config"].includes(code))
    return "Check the case file path, questions, sources and Unix time window. Use --init and choose investigate to create a new case.";
  if (code === "invalid_setup")
    return "Check the absolute path and use a readable JSON file up to 1 MiB. See --help for command forms.";
  if (code === "invalid_config")
    return "Check 1–38 distinct source IDs, options and connections against --provider-schemas. For cases use --investigation-plan.";
  if (code === "history_required")
    return "Configure private history for this source or select a mode that needs no history.";
  return "See --provider-schemas.";
}

export async function runLocalDecisions(loadRuntime = async () => {}) {
  const args = process.argv.slice(2);
  // Retired forms must never fall through to loading an operand as a source file.
  if (args[0] === "studio" || /^--(?:query-|compose(?:$|-)|ops-|release-|investigate-(?:ops|release|performance|efficiency)$|performance-plan$|efficiency-plan$)/.test(args[0] ?? "")) {
    process.stderr.write("This command was retired in HuGR MCP 2. Use --init to select diagnostics or --investigate for an incident. See docs/upgrade.md.\n");
    process.exitCode = 1;
    return;
  }
  const discovery = args[0] === "--discover";
  const investigation = ["--investigation-plan", "--investigate"].includes(args[0]);
  const upgrade = args[0] === "--upgrade-plan";
  const provider = (discovery && args.length === 2) || upgrade || investigation || ["--preflight", "--replay", "--providers", "--provider-schemas", "--collect-once", "--evidence-templates"].includes(args[0]);
  let providerError;
  try {
    const fromSql = args[0] === "--migrations";
    const needsPath = args[0] === "--init" || (provider && args[0] !== "--provider-schemas");
    if (discovery && args.length === 2 && !isAbsolute(args[1])) throw Error();
    if (args.length !== (fromSql ? 4 : needsPath ? 2 : 1) && !(upgrade && args.length === 3)) throw Error();
    if (args[0] === "--version") {
      process.stdout.write(version + "\n");
      return;
    }
    if (args[0] === "--help") {
      process.stdout.write(`HuGR MCP operational diagnostics
Run ${packageName} with one command below. Use absolute paths.

Start in a terminal
  --version  Print the installed release version
  --init /path/selection.json  Create a new private file and print MCP client JSON
       Choose search for a diagnostic or investigate for a case.
       Try investigate, demo, all for a synthetic incident without credentials.

Review locally before launch. These checks do not test provider access.
  --preflight /path/selection.json  Validate a selection and its host configuration
  --investigation-plan /path/case.json  Preview questions and planned reads
  --provider-schemas  Print provider options and connection schemas
  --schemas  Print local input schemas
  --evidence-templates /path/selection.json  Print evidence templates

Launch through an MCP client. Stdio servers wait for requests.
  --discover  Search and run all 108 synthetic diagnostics plus six investigations
  --discover /path/selection.json  Search the catalog and run only host-selected diagnostics
  --demo  Serve a synthetic Stripe refund without credentials
  --providers /path/selection.json  Collect and serve selected diagnostics
  --investigate /path/case.json  Serve only the selected investigations
  /path/sources.json  Analyze local records
  --migrations DIR REVISION HISTORY_PATH  Compare Supabase migrations with local history
  --replay /path/selection.json  Serve a saved encrypted batch

Manage snapshots in a terminal
  --collect-once /path/selection.json  Run one collection and print ready and seeded IDs
  --upgrade-plan /path/selection.json [NEW_ABSOLUTE_DIR]
       Inspect saved answers offline and optionally prepare a separate selection

Supply read-only credentials through the host environment. API reads may incur charges.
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
      const caseFile = cases ? await loadFile(args[1]) : null;
      const batch = cases ? { registry: await cases.investigate(caseFile) }
        : args[0] === "--replay" ? await remote.replayBatch(await loadFile(args[1]))
        : provider ? await providerSession(remote, args[1]) : null;
      if (batch?.seeded?.length) {
        process.stderr.write("Baseline only. Collect again later for " + batch.seeded.join(", ") + ".\n");
      }
      const directory = discovery ? await import("./discovery.mjs") : null;
      if (discovery && provider && !(batch?.registry instanceof Map)) throw Error();
      const tools = discovery ? await directory.discover(provider ? batch.registry : undefined)
        : batch?.registry ?? (args[0] === "--demo" ? await demo(bindDecisions)
        : bindDecisions(fromSql ? await migrations(args[1], args[2], args[3]) : await loadFile(args[0])));
      const server = createLocalServer(tools, {
        serverInfo: { name: packageName, version },
        ...(discovery && { instructions: directory.instructions(Boolean(batch)) }),
        ...(cases?.syntheticCase(caseFile) && { instructions: cases.demoWarning }),
        textMode: readResultTextMode(process.env.HUGR_MCP_TEXT_MODE),
      });
      await server.connect(new StdioServerTransport());
    }
  } catch (error) {
    if (provider) {
      const failure = providerError && error instanceof providerError ? error : { code: "invalid_setup" };
      const reason = [failure.id, failure.code].filter(Boolean).join(" ");
      const hint = recoveryHint(args[0], failure.code);
      process.stderr.write("Provider decisions failed to start (" + reason + "). " + hint + "\n");
    } else if (args[0] !== "--migrations" && (args.length !== 1 || args[0].startsWith("-"))) {
      process.stderr.write("Local decisions failed to start. Use --help for command forms or --init with a new absolute file path for guided setup.\n");
    } else process.stderr.write("Local decisions failed to start. Check the runtime installation and the version 1 source file (maximum 1 MiB). Use --schemas for data formats.\n");
    process.exitCode = 1;
  }
}
