#!/usr/bin/env node
// Source checkout only. Stdio accepts no recipe content or filenames.
import { dirname, resolve } from "node:path";
import { z } from "zod";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { liveTemplate } from "../providers/recipe-template.mjs";
import { probeLive } from "../providers/recipe-checkout.mjs";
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
  "node --import tsx bin/smart-queries.mjs catalog | schema | init | init-live RECIPE | check RECIPE HOST | run RECIPE HOST | serve RECIPE HOST | probe-live HOST | run-live RECIPE HOST | serve-live RECIPE HOST";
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
  if (args.length === 2 && command === "init-live")
    return print(liveTemplate(await readDocument(recipePath)));
  if (args.length === 2 && command === "probe-live")
    return print(await probeLive(await readDocument(recipePath)));
  if (
    args.length !== 3 ||
    !["check", "run", "serve", "run-live", "serve-live"].includes(command)
  )
    throw Error("usage");
  const recipe = await readDocument(recipePath),
    host = await readDocument(hostPath);
  if (command === "check") return print(planRecipe(recipe, host).summary);
  const live = command.endsWith("-live");
  const tool = await snapshot(
    recipe,
    host,
    dirname(resolve(hostPath)),
    live ? {} : undefined,
  );
  if (command === "run" || command === "run-live") {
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
    "invalid_config",
    "incompatible_basis",
    "pagination_cycle",
    "row_limit",
    "invalid_recipe",
    "invalid_host",
    "unsupported_shape",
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
    "collection_mode_mismatch",
    "not_configured",
    "access_denied",
    "rate_limited",
    "read_limit",
    "timeout",
    "upstream_failed",
    "not_found",
    "response_too_large",
    "invalid_or_incomplete_sentry_evidence",
    "sentry_page_cap",
    "incomplete_evidence",
  ];
  const reason = known.includes(error.code)
    ? error.code
    : known.includes(error.message)
      ? error.message
      : "invalid_setup";
  console.error("Smart Query failed (" + reason + "). " + usage);
  process.exitCode = 1;
}
