// Shared execution path for the checkout launcher and the release bundle.
import { loadFile, migrationManifest } from "../providers/files.mjs";
import { packageName, version } from "./release.mjs";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { isAbsolute } from "node:path";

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

export async function runLocalDecisions(loadRuntime = async () => {}, loadStudio) {
  const args = process.argv.slice(2);
  const investigation = ["--investigation-plan", "--investigate"].includes(args[0]);
  const opsMode = ["--ops-catalog","--ops-schema","--ops-plan","--investigate-ops","--ops-demo"].includes(args[0]);
  const releaseMode = ["--release-catalog","--release-schema","--release-plan","--investigate-release","--release-demo"].includes(args[0]);
  const upgrade = args[0] === "--upgrade-plan";
  const provider = upgrade || investigation || ["--preflight", "--replay", "--providers", "--provider-schemas", "--collect-once", "--evidence-templates"].includes(args[0]);
  let providerError;
  try {
    if (args[0] === "--compose" || args[0] === "--compose-demand" || args[0]?.startsWith("--query-")) {
      await loadRuntime();
      const { queryCommand, queryError } = await import("./query-commands.mjs");
      try {
        await queryCommand(args);
      } catch (error) {
        process.stderr.write(queryError(error));
        process.exitCode = 1;
      }
      return;
    }
    if (args[0] === "studio") {
      if (args.length !== 1) throw Error("invalid_setup");
      await loadRuntime();
      const { launchStudio } = await import("../studio/server.mjs");
      await launchStudio(await loadStudio());
      return;
    }
    if (opsMode) {
      const flag=args[0], noArg=["--ops-catalog","--ops-schema"].includes(flag);
      if(args.length!==(noArg?1:2))throw Error("invalid_setup");
      if(["--ops-plan","--investigate-ops"].includes(flag)&&!isAbsolute(args[1]))throw Error("invalid_setup");
      await loadRuntime();
      const {opsCatalog,opsPlanSchema,opsPlan,collectOps,namedOpsDemo,opsRegistry}=await import("../providers/ops-mcp.mjs");
      if(flag==="--ops-catalog"){process.stdout.write(JSON.stringify(opsCatalog(),null,2)+"\n");return;}
      if(flag==="--ops-schema"){
        const {z}=await import("zod");
        process.stdout.write(JSON.stringify(z.toJSONSchema(opsPlanSchema,{io:"input"}),null,2)+"\n");return;
      }
      if(flag==="--ops-plan"){process.stdout.write(JSON.stringify(opsPlan(await loadFile(args[1])),null,2)+"\n");return;}
      const report=flag==="--ops-demo"?namedOpsDemo(args[1]):await collectOps(await loadFile(args[1]));
      const {createLocalServer}=await import("../src/server.ts");
      const {readResultTextMode}=await import("../src/result-text.ts");
      const server=createLocalServer(opsRegistry(report),{
        serverInfo:{name:packageName,version},
        textMode:readResultTextMode(process.env.HUGR_MCP_TEXT_MODE),
        instructions:report.synthetic?"Synthetic OPS demo. No provider access.":"Host-bound read-only OPS evidence; no automated operational actions."
      });
      await server.connect(new StdioServerTransport());
      return;
    }
    if (releaseMode) {
      const flag=args[0], noArg=["--release-catalog","--release-schema"].includes(flag);
      if(args.length!==(noArg?1:2))throw Error("invalid_setup");
      if(["--release-plan","--investigate-release"].includes(flag)&&!isAbsolute(args[1]))throw Error("invalid_setup");
      await loadRuntime();
      providerError=(await import("../providers/transport.mjs")).CollectionFailure;
      const {releaseCatalog,namedReleaseDemo,releaseRegistry}=await import("../providers/release-mcp.mjs");
      if(flag==="--release-catalog"){
        process.stdout.write(JSON.stringify(releaseCatalog(),null,2)+"\n");
        return;
      }
      const {releasePlanSchema,releasePlan,collectRelease}=await import("../providers/release-collection.mjs");
      if(flag==="--release-schema"){
        const {z}=await import("zod");
        process.stdout.write(JSON.stringify(z.toJSONSchema(releasePlanSchema),null,2)+"\n");
        return;
      }
      if(flag==="--release-plan"){
        process.stdout.write(JSON.stringify(releasePlan(await loadFile(args[1])),null,2)+"\n");
        return;
      }
      const report=flag==="--release-demo"?namedReleaseDemo(args[1]):await collectRelease(await loadFile(args[1]));
      const {createLocalServer}=await import("../src/server.ts");
      const {readResultTextMode}=await import("../src/result-text.ts");
      const server=createLocalServer(releaseRegistry(report),{
        serverInfo:{name:packageName,version},
        textMode:readResultTextMode(process.env.HUGR_MCP_TEXT_MODE),
        instructions:report.synthetic?"Synthetic release demo. No provider access.":"Read-only release evidence. No automated approval or remediation."
      });
      await server.connect(new StdioServerTransport());
      return;
    }
    const fromSql = args[0] === "--migrations";
    const needsPath = args[0] === "--init" || (provider && args[0] !== "--provider-schemas");
    if (args.length !== (fromSql ? 4 : needsPath ? 2 : 1) && !(upgrade && args.length === 3)) throw Error();
    if (args[0] === "--version") {
      process.stdout.write(version + "\n");
      return;
    }
    if (args[0] === "--help") {
      process.stdout.write(`HuGR MCP operational diagnostics
Run ${packageName} with one command below. Use absolute paths.

Start in a terminal
  studio  Open Smart Queries Studio on a private loopback port. Keep the printed link private.
  --version  Print the installed release version
  --init /path/selection.json  Create a new private file and print MCP client JSON
       Choose search for a diagnostic or investigate for a case.
       Try investigate, demo, all for a synthetic incident without credentials.

Smart Queries
  --query-catalog  List Studio recipes, diagnostic compositions and analyses
  --query-demo ID  Try a Studio template or analysis with synthetic data
  --query-example ID  Print a synthetic analysis document
  --query-schema ID  Inspect analysis roles, numeric checks and result schema
  --query-plan FILE  Validate a fixed analysis and print its snapshot hash
  --query-list  Show saved IDs and whether each uses live data
  --query-suggest SELECTION [KEYWORDS]  Find investigations using authorized sources
  --query-plan SELECTION TEMPLATE_OR_REQUEST_PATH  Preview sources and read limits
  --query-execute QUESTION [HOST_OR_SELECTION]  Run a portable question or local analysis
  --query-execute rollout_exposure SELECTION  Collect two selected CloudWatch diagnostics
  --query-run ID [SELECTION]  Run a saved profile once
  --query-watch ID SECONDS COUNT [--rolling or SELECTION]  Record 1–1000 runs, 60–86400 seconds apart
  --query-history ID  Read private history offline

Review locally before launch. These checks do not test provider access.
  --preflight /path/selection.json  Validate a selection and its host configuration
  --investigation-plan /path/case.json  Preview questions and planned reads
  --provider-schemas  Print provider options and connection schemas
  --ops-catalog  List opt-in incident and operations questions
  --ops-schema  Print private OPS plan schema
  --ops-plan /path/plan.json  Validate the OPS plan without provider access
  --release-catalog  List opt-in Release Intelligence questions and qualification scope
  --release-schema  Print the host-only Release Intelligence plan schema
  --release-plan /path/plan.json  Validate the release plan; no provider access
  --schemas  Print local input schemas
  --evidence-templates /path/selection.json  Print evidence templates

Launch through an MCP client. Stdio servers wait for requests.
  --demo  Serve a synthetic Stripe refund without credentials
  --compose-demand SELECTION [MAX_READS]  Plan first, collect on execution (default 64 reads)
  --query-serve FILE [SHA256]  Serve one local analysis with optional snapshot pin
  --query-serve ID [SHA256 [SELECTION]]  Serve a saved Studio query, optionally pinned
  --compose /path/selection.json [TEMPLATE_ID|REQUEST_PATH]  Compose over a snapshot or serve one fixed plan
    Append --with-details to a fixed plan to expose its individual diagnostics too
  --providers /path/selection.json  Collect and serve selected diagnostics
  --investigate /path/case.json  Serve only the selected investigations (including opt-in revenue candidates)
  --investigate-release /path/plan.json  Serve one scoped Release Intelligence question
  --release-demo ID  Serve a synthetic release question (C01, R01, E01, G01)
  --investigate-ops /path/plan.json  Collect and serve one host-bound OPS question
  --ops-demo ID  Serve a synthetic OPS question (OPS-01, OPS-04, OPS-10, OPS-11, OPS-12)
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
    const caseFile = investigation ? await loadFile(args[1]) : null;
    const revenue = caseFile?.kind === "revenue" ? await import("../providers/revenue.mjs") : null;
    const cases = investigation && !revenue ? await import("../providers/investigations.mjs") : null;
    if (upgrade) {
      const plan = await remote.upgradePlan(await loadFile(args[1]), args[2]);
      process.stdout.write(JSON.stringify(plan) + "\n");
    } else if (args[0] === "--investigation-plan") {
      const plan = revenue ? revenue.revenuePlan(caseFile) : await cases.investigationPlan(caseFile);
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
      const batch = revenue ? { registry: await revenue.investigateRevenue(caseFile) }
        : cases ? { registry: await cases.investigate(caseFile) }
        : args[0] === "--replay" ? await remote.replayBatch(await loadFile(args[1]))
        : provider ? await providerSession(remote, args[1]) : null;
      if (batch?.seeded?.length) {
        process.stderr.write("Baseline only. Collect again later for " + batch.seeded.join(", ") + ".\n");
      }
      const tools = batch?.registry ?? (args[0] === "--demo" ? await demo(bindDecisions)
        : bindDecisions(fromSql ? await migrations(args[1], args[2], args[3]) : await loadFile(args[0])));
      const server = createLocalServer(tools, {
        serverInfo: { name: packageName, version },
        ...(cases?.syntheticCase(caseFile) && { instructions: cases.demoWarning }),
        textMode: readResultTextMode(process.env.HUGR_MCP_TEXT_MODE),
      });
      await server.connect(new StdioServerTransport());
    }
  } catch (error) {
    if (args[0] === "studio") {
      process.stderr.write("Studio failed to start. Run hugr-mcp studio without extra arguments and verify the installation.\n");
    } else if (opsMode) {
      process.stderr.write("OPS Intelligence failed to start (invalid_setup). Use --ops-catalog, --ops-schema, --ops-plan or --investigate-ops. Verify the private absolute plan path and authorized read-only configuration.\n");
    } else if (releaseMode) {
      const code=providerError&&error instanceof providerError?error.code:"invalid_setup";
      process.stderr.write("Release Intelligence failed to start ("+code+"). Use --release-catalog, --release-schema, --release-plan or --investigate-release. Verify the private absolute plan path and authorized read-only configuration.\n");
    } else if (provider) {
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
