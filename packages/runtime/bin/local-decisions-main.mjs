// Shared execution path for the checkout launcher and the experimental bundle.
import { loadFile, migrationManifest } from "../providers/files.mjs";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

async function migrations(dir, revision, historyPath) {
  const manifest = await migrationManifest(dir, revision);
  const history = await loadFile(historyPath);
  return { version: 1, sources: [{ id: "supabase/schema_deploy_gate", data: { manifest, history } }] };
}

export async function runLocalDecisions(loadRuntime = async () => {}) {
  const args = process.argv.slice(2);
  const provider = ["--preflight", "--replay", "--providers", "--provider-schemas", "--collect-once", "--evidence-templates"].includes(args[0]);
  let providerError;
  try {
    const fromSql = args[0] === "--migrations";
    if (args.length !== (fromSql ? 4 : provider && args[0] !== "--provider-schemas" ? 2 : 1)) throw Error();
    await loadRuntime();
    const { bindDecisions, sourceSchemas } = await import("../src/candidates/operational-decisions.ts");
    const remote = provider ? await import("../providers/session.mjs") : null;
    if (provider) providerError = (await import("../providers/transport.mjs")).CollectionFailure;
    if (args[0] === "--schemas" || args[0] === "--provider-schemas") {
      process.stdout.write(JSON.stringify(provider ? remote.providerSchemas() : sourceSchemas(), null, 2) + "\n");
    } else if (args[0] === "--preflight") {
      const status = await remote.preflight(await loadFile(args[1]));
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
      const batch = args[0] === "--replay" ? await remote.replayBatch(await loadFile(args[1]))
        : provider ? await remote.collectBatch(await loadFile(args[1])) : null;
      if (batch?.seeded.length) {
        process.stderr.write("Baseline only. Collect again later for " + batch.seeded.join(", ") + ".\n");
      }
      const tools = batch?.registry ?? bindDecisions(fromSql ? await migrations(args[1], args[2], args[3]) : await loadFile(args[0]));
      const server = createLocalServer(tools, { textMode: readResultTextMode(process.env.HUGR_MCP_TEXT_MODE) });
      await server.connect(new StdioServerTransport());
    }
  } catch (error) {
    if (provider) {
      const reason = providerError && error instanceof providerError
        ? [error.id, error.code].filter(Boolean).join(" ") : "invalid_setup";
      process.stderr.write("Provider decisions failed to start (" + reason + "). See --provider-schemas.\n");
    } else process.stderr.write("Local decisions failed to start. Check the runtime installation and the version 1 source file (maximum 1 MiB). Use --schemas for data formats.\n");
    process.exitCode = 1;
  }
}
