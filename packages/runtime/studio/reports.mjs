// Build-time projections only. No raw files or private host settings in the CLI.
import { roles, signals } from "../providers/coincidence.mjs";
import { digest } from "../providers/candidates/01-data/cohort.mjs";
import { snapshot } from "../providers/recipes.mjs";
import { metrics, library, checkout, recipeFor } from "./model.mjs";
import { examples, sampleHost } from "./samples.mjs";

export async function demoReports() {
  const reports = {};
  async function add(config) {
    const recipe = recipeFor(config);
    const host = await sampleHost(config);
    const tool = await snapshot(recipe, host, examples);
    const response = await tool.invoke({}, new AbortController().signal);
    const result = response.structuredContent?.findings;
    if (response.isError || result?.synthetic !== true) throw Error("invalid_demo");
    reports[digest({ ...recipe, id: "demo" })] = result;
  }
  for (const item of library) {
    const [first, second] = metrics[item.metric].sources;
    await add({ ...item, first, second });
  }
  const choices = Object.fromEntries(roles.map(k => [k, signals[k].providers[0]]));
  for (let mask = 1; mask < 2 ** roles.length; mask++) {
    const selected = roles.filter((_, i) => mask & (1 << i));
    if (selected.length >= 2) await add({ ...checkout, choices, selected });
  }
  return reports;
}
