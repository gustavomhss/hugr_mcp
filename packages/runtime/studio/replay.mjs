import { roles, signals } from "../providers/coincidence.mjs";
// Use only bundled synthetic fixtures. Reconstruct the selection locally.
import { readDocument, snapshot } from "../providers/recipes.mjs";
import { readQuestion } from "./questions.mjs";
import { metrics, readRecipe } from "./model.mjs";
import { examples, sampleHost } from "./samples.mjs";
try {
  const [file, ...args] = process.argv.slice(2);
  if (!file) throw Error();
  const { recipe } = readQuestion(JSON.stringify(await readDocument(file)));
  const config = readRecipe(JSON.stringify(recipe));
  let host;
  if (config.metric === "checkout") {
    const keys = roles.filter((k) => Object.hasOwn(recipe.inputs, k));
    if (args.length && args.length !== keys.length) throw Error();
    const choices = Object.fromEntries(
      keys.map((k, i) => [k, args[i] ?? signals[k].providers[0]]),
    );
    host = await sampleHost({ ...config, choices });
  } else {
    if (args.length && args.length !== 2) throw Error();
    const [first, second] = args.length ? args : metrics[config.metric].sources;
    host = await sampleHost({ ...config, first, second });
  }
  const task = await snapshot(recipe, host, examples);
  const response = await task.invoke({}, new AbortController().signal);
  if (response.isError) throw Error();
  console.log(JSON.stringify(response.structuredContent.findings, null, 2));
} catch {
  console.error(
    "Use a supported Studio recipe and compatible sample sources.\nnode --import tsx studio/replay.mjs RECIPE [SOURCES IN ROLE ORDER]",
  );
  process.exitCode = 1;
}
