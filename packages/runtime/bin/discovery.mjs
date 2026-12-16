// A directory is metadata. Only the registry bound at startup can supply handlers.
import { z } from "zod";
import { ToolSchema } from "@modelcontextprotocol/sdk/types.js";
import { errorResult } from "../src/registry.ts";
import { bindDecisions } from "../src/candidates/operational-decisions.ts";
import { tasks } from "../providers/tasks/index.mjs";
import { bindTask } from "../providers/tasks/bind.mjs";
import { providerFor } from "../providers/transport.mjs";
import { demoWarning, investigate, syntheticCase } from "../providers/investigations.mjs";
import { diagnostics, matches } from "./configure-search.mjs";
import shop from "../examples/investigation.json" with { type: "json" };
import rows from "../examples/directory.json" with { type: "json" };

const catalog = new Map(rows.map(row => [row.name, row]));
const providers = [...new Set(rows.map(row => providerFor(row.id)))].sort();
const name = z.string().regex(/^[a-zA-Z0-9_.-]{1,128}$/).describe("Exact diagnostic name from hugr_search.");
const object = z.record(z.string(), z.unknown());
const item = z.strictObject({
  name, id: z.string(), provider: z.enum(providers), question: z.string(),
  mode: z.enum(["synthetic", "selected", "unavailable"]),
});
const search = z.strictObject({
  query: z.string().trim().min(1).max(240).optional().describe("Short English keywords, diagnostic name or catalog ID. Omit to browse."),
  provider: z.enum(providers).optional().describe("Limit results to one provider."),
  availableOnly: z.boolean().optional().describe("Only show diagnostics runnable in this session."),
  offset: z.int().min(0).max(rows.length).optional().describe("Resume at nextOffset from a previous page."),
  limit: z.int().min(1).max(10).optional().describe("Page size, default 5."),
});
const describe = z.strictObject({ name });
const run = describe.extend({
  arguments: object.optional().describe("Match the inputSchema from hugr_describe. Omit for the synthetic example. Never pass credentials or a selection."),
});

export function instructions(selected) {
  return (selected ? "Only diagnostics selected by the host can run. " : demoWarning + " ")
    + "Use hugr_search to find a diagnostic, hugr_describe for its arguments, then hugr_run with the exact name.";
}

function syntheticRegistry() {
  const sources = rows.filter(r => !tasks.has(r.id)).map(({ id, data }) => ({ id, data }));
  const registry = bindDecisions({ version: 1, sources });
  for (const { id, name, data } of rows) {
    if (tasks.has(id)) registry.set(name, bindTask(id, tasks.get(id), data));
  }
  return registry;
}

function gateway(key, description, input, output, execute, openWorldHint = false) {
  const descriptor = ToolSchema.parse({
    name: key, description, inputSchema: z.toJSONSchema(input, { io: "input" }),
    outputSchema: z.toJSONSchema(output),
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint },
  });
  return [key, {
    id: "hugr/" + key, descriptor,
    async invoke(raw, signal) {
      if (signal.aborted) return errorResult("cancelled");
      const parsed = input.safeParse(raw);
      if (!parsed.success) return errorResult("invalid_arguments");
      const result = await execute(parsed.data, signal);
      if (result.isError) return result;
      const structuredContent = output.parse(result);
      return { structuredContent, content: [{ type: "text", text: JSON.stringify(structuredContent) }] };
    },
  }];
}

export async function discover(selected) {
  const synthetic = selected === undefined;
  const registry = synthetic ? syntheticRegistry() : selected;
  if (catalog.size !== rows.length || diagnostics().length !== catalog.size
    || diagnostics().some(d => catalog.get(d.name)?.id !== d.id)
    || (synthetic && registry.size !== catalog.size)) throw Error("invalid_directory");
  for (const [key, tool] of registry) {
    if (catalog.get(key)?.id !== tool.id || key !== tool.descriptor.name) throw Error("invalid_selection");
  }

  const tools = new Map();
  if (synthetic) {
    if (!syntheticCase(shop)) throw Error("invalid_demo");
    const deny = () => { throw Error("offline_only"); };
    for (const [key, tool] of await investigate(shop, { env: {}, fetchImpl: deny, run: deny })) tools.set(key, tool);
  }
  function summary({ id, name, question }) {
    return { id, name, question, provider: providerFor(id),
      mode: synthetic ? "synthetic" : registry.has(name) ? "selected" : "unavailable" };
  }
  const scope = synthetic ? demoWarning : "Only diagnostics selected by the host can run.";
  const add = (...args) => tools.set(...gateway(...args));
  add("hugr_search",
    "Find read-only diagnostics across 108 questions by keyword, provider or ID. Try 'stripe refunds' or omit query to browse. Returns names, availability and nextOffset. Pass a name to hugr_describe. " + scope,
    search, z.strictObject({ total: z.int(), nextOffset: z.int().nullable(), results: z.array(item) }),
    ({ query, provider, availableOnly, offset = 0, limit = 5 }) => {
      const entries = (query ? matches(query, catalog) : rows).map(r => summary(catalog.get(r.name)))
        .filter(r => (!provider || r.provider === provider) && (!availableOnly || r.mode !== "unavailable"));
      return { total: entries.length, nextOffset: offset + limit < entries.length ? offset + limit : null,
        results: entries.slice(offset, offset + limit) };
    });
  add("hugr_describe",
    "Inspect one diagnostic from hugr_search before execution. Returns prerequisites, availability and, when runnable, the exact input and result schemas for hugr_run. Synthetic sessions include a working example. " + scope,
    describe, item.extend({ requires: z.string(), inputSchema: object.optional(), outputSchema: object.optional(),
      example: run.optional(), setup: z.string().optional() }),
    ({ name }) => {
      const row = catalog.get(name);
      if (!row) return errorResult("unknown_tool");
      const info = { ...summary(row), requires: row.requires };
      const tool = registry.get(name);
      if (!tool) return { ...info, setup: "Ask the host to add this diagnostic via --init and restart --discover with the selection." };
      const { inputSchema, outputSchema } = tool.descriptor;
      return { ...info, inputSchema, outputSchema, ...(synthetic && { example: { name, arguments: row.arguments } }) };
    });
  add("hugr_run",
    "Run one read-only diagnostic by exact name. Use hugr_describe for arguments. Returns mode and the original observation with findings and source digest. "
      + scope + (synthetic ? " Omit arguments to run the bundled example." : " Unavailable diagnostics return not_selected."),
    run, z.strictObject({ mode: z.enum(["synthetic", "selected"]), result: object }),
    async ({ name, arguments: args }, signal) => {
      const row = catalog.get(name);
      if (!row) return errorResult("unknown_tool");
      const tool = registry.get(name);
      if (!tool) return errorResult("not_selected");
      const result = await tool.invoke(args ?? (synthetic ? row.arguments : {}), signal);
      if (result.isError) return result;
      return { mode: synthetic ? "synthetic" : "selected", result: result.structuredContent };
    }, !synthetic);
  return tools;
}
