import { roles, signals } from "../providers/coincidence.mjs";
import { projectCheckout } from "../providers/recipe-checkout.mjs";
// Build exclusively from the repository's synthetic cases. Only the bounded
// observations and declared semantics reach the browser.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { sampleFiles } from "./package-inputs.mjs";
import { planRecipe, readDocument } from "../providers/recipes.mjs";
import { bindTask, collectTask } from "../providers/tasks/bind.mjs";
import { projectCatalog } from "../providers/candidates/01-data/composer.mjs";
import {
  metrics,
  library,
  checkout,
  recipeFor,
  bindingsFor,
} from "./model.mjs";
export const examples = fileURLToPath(
  new URL("../examples/recipes/", import.meta.url),
);
function sampleFile(name) {
  if (!sampleFiles.includes(name)) throw Error("Unreviewed Studio sample");
  return resolve(examples, name);
}
export async function sampleHost(config) {
  const host = await readDocument(sampleFile(config.metric + ".host.json"));
  if (host.synthetic !== true) throw Error("synthetic selection required");
  if (config.metric === "checkout") {
    const recipe = recipeFor(config);
    if (!recipe.inputs.revenue) delete host.ledger;
    for (const k of roles) {
      if (!Object.hasOwn(recipe.inputs, k)) {
        delete host.sources[k];
        continue;
      }
      const provider = config.choices[k];
      if (!signals[k].providers.includes(provider))
        throw Error("invalid_binding");
      host.sources[k] = {
        provider,
        file: "checkout/" + k + "-" + provider + ".json",
        coverage: "complete",
      };
    }
    return host;
  }
  host.bindings = bindingsFor(config);
  for (const name of Object.keys(host.sources))
    if (!Object.values(host.bindings).some(([source]) => source === name))
      delete host.sources[name];
  return host;
}
export async function makeSamples() {
  const samples = {};
  for (const [key, metric] of Object.entries(metrics)) {
    const host = await readDocument(sampleFile(key + ".host.json"));
    if (host.synthetic !== true) throw Error("synthetic selection required");
    if (key === "checkout") {
      samples[key] = await checkoutSamples(host, metric.cases);
      continue;
    }
    const recipe = recipeFor(library.find((x) => x.metric === key));
    const { sources } = planRecipe(recipe, host);
    const cases = (samples[key] = []);
    for (const scenario of [0, 1, 2]) {
      const reports = {};
      for (const [
        src,
        { id, entry, options, input, decl, project },
      ] of sources) {
        const path = sampleFile(host.sources[src].file);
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

async function checkoutSamples(host, cases) {
  const { before, after } = host;
  const scenarios = cases.map(() => ({ before, after, reports: {} }));
  for (const key of roles) {
    for (const provider of signals[key].providers) {
      const choices = Object.fromEntries(
        roles.map((k) => [k, k === key ? provider : signals[k].providers[0]]),
      );
      const selection = await sampleHost({ ...checkout, choices });
      const plan = planRecipe(recipeFor(checkout), selection);
      const src = JSON.parse(
        await readFile(sampleFile(selection.sources[key].file), "utf8"),
      );
      for (const [index, sample] of scenarios.entries()) {
        const data = structuredClone(src);
        if (index === 1 && key === "deploy") {
          if (provider === "github")
            data.rows[0].created_at = new Date(
              (after[0] - 10) * 1000,
            ).toISOString();
          else data.rows[0].ready = (after[0] - 10) * 1000;
        }
        if (index === 2 && key === "latency") data.coverage = "partial";
        if (index === 3 && key === "failures")
          for (let i = 20; i < 40; i++)
            data.rows[i].status = data.rows[i - 20].status;
        sample.reports[key] ??= {};
        sample.reports[key][provider] = await projectCheckout(
          plan,
          key,
          Buffer.from(JSON.stringify(data)),
        );
      }
    }
  }
  return scenarios;
}
