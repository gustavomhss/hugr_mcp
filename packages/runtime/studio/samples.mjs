// Build exclusively from the repository's synthetic cases. Only the bounded
// observations and declared semantics reach the browser.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { planRecipe, readDocument } from "../providers/recipes.mjs";
import { bindTask, collectTask } from "../providers/tasks/bind.mjs";
import { projectCatalog } from "../providers/candidates/01-data/composer.mjs";
import { metrics, library, recipeFor, bindingsFor } from "./model.mjs";
export const examples = fileURLToPath(
  new URL("../examples/recipes/", import.meta.url),
);
export async function sampleHost(config) {
  const host = await readDocument(
    resolve(examples, config.metric + ".host.json"),
  );
  if (host.synthetic !== true) throw Error("synthetic selection required");
  host.bindings = bindingsFor(config);
  for (const name of Object.keys(host.sources))
    if (!Object.values(host.bindings).some(([source]) => source === name))
      delete host.sources[name];
  return host;
}
export async function makeSamples() {
  const samples = {};
  for (const [key, metric] of Object.entries(metrics)) {
    const host = await readDocument(resolve(examples, key + ".host.json"));
    if (host.synthetic !== true) throw Error("synthetic selection required");
    const recipe = recipeFor(library.find((x) => x.metric === key));
    const { sources } = planRecipe(recipe, host);
    const cases = (samples[key] = []);
    for (const scenario of [0, 1, 2]) {
      const reports = {};
      for (const [
        src,
        { id, entry, options, input, decl, project },
      ] of sources) {
        const path = resolve(examples, host.sources[src].file);
        let bytes = await readFile(path);
        if (scenario && src !== "csv") {
          const records = JSON.parse(bytes);
          if (key === "cloud") {
            if (scenario === 1) records.periods.after.coverage = "partial";
            else records.periods.after.records = [];
          }
          if (src === "json") {
            if (scenario === 1) records[3].numerator--;
            else records.pop();
          }
          if (scenario === 1 && src === "abacatepay")
            Object.assign(records.rows[1], {
              status: "PENDING",
              paidAmount: null,
            });
          if (scenario === 2 && src === "stripe")
            records.rows[0].amount_captured = 600;
          bytes = Buffer.from(JSON.stringify(records));
        }
        const data = await collectTask(
          { id, entry, kind: "local", options, connection: {} },
          input(bytes),
        );
        const tool = bindTask(id, entry, data);
        const response = await tool.invoke({}, new AbortController().signal);
        const [projection] = projectCatalog([tool.descriptor], [decl]);
        reports[src] = {
          entry: projection,
          ...project(response.structuredContent.findings.answer),
        };
      }
      cases.push(reports);
    }
  }
  return samples;
}
