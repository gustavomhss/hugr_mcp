#!/usr/bin/env node
// Source checkout only. Stdio accepts no recipe content or filenames.
import { dirname, resolve } from "node:path";
import { z } from "zod";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createLocalServer } from "../src/server.ts";
import {
  catalog,
  recipeSchema,
  readDocument,
  planRecipe,
  snapshot,
} from "../providers/recipes.mjs";

const print = (data) =>
  process.stdout.write(JSON.stringify(data, null, 2) + "\n");
const usage =
  "node --import tsx bin/smart-queries.mjs catalog | schema | init | check RECIPE HOST | run RECIPE HOST | serve RECIPE HOST";
async function main(args) {
  const [command, recipePath, hostPath] = args;
  if (args.length === 1) {
    if (command === "--help") return console.log(usage);
    if (command === "catalog") return print(catalog);
    if (command === "schema") return print(z.toJSONSchema(recipeSchema));
    if (command === "init")
      return print(
        await readDocument(
          new URL("../examples/recipes/verified-change.json", import.meta.url),
        ),
      );
  }
  if (args.length !== 3 || !["check", "run", "serve"].includes(command))
    throw Error("usage");
  const recipe = await readDocument(recipePath),
    host = await readDocument(hostPath);
  if (command === "check") return print(planRecipe(recipe, host).summary);
  const tool = await snapshot(recipe, host, dirname(resolve(hostPath)));
  if (command === "run") {
    const response = await tool.invoke({}, new AbortController().signal);
    if (response.isError) throw Error("invalid report");
    return print(response.structuredContent);
  }
  const server = createLocalServer(new Map([[tool.descriptor.name, tool]]), {
    instructions:
      "Local Smart Query snapshot. Check coverage and conflicts before interpreting the result.",
  });
  await server.connect(new StdioServerTransport());
}
try {
  await main(process.argv.slice(2));
} catch (error) {
  const known = [
    "invalid_recipe",
    "invalid_host",
    "invalid_contract",
    "invalid_response",
    "invalid_roles",
    "invalid_output",
    "invalid_step",
    "invalid_reference",
    "semantic_mismatch",
    "capability_mismatch",
    "window_mismatch",
    "invalid_window",
    "same_source",
    "missing_source",
    "unused_source",
    "unrelated_check",
    "scope_mismatch",
    "missing_period",
    "incompatible_currency",
    "incompatible_window",
    "conflicting_evidence",
    "amount_overflow",
    "malformed_row",
    "budget_exceeded",
  ];
  const reason = known.includes(error.code)
    ? error.code
    : known.includes(error.message)
      ? error.message
      : "invalid_setup";
  console.error("Smart Query failed (" + reason + "). " + usage);
  process.exitCode = 1;
}
