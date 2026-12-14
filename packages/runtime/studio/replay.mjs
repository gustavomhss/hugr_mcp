// Use only bundled synthetic fixtures. Reconstruct the selection locally.
import { readDocument, snapshot } from "../providers/recipes.mjs";
import { metrics, readRecipe } from "./model.mjs";
import { examples, sampleHost } from "./samples.mjs";
try {
  const [file, ...args] = process.argv.slice(2);
  if (!file || ![0, 2].includes(args.length)) throw Error();
  const recipe = await readDocument(file);
  const config = readRecipe(JSON.stringify(recipe));
  const [first, second] = args.length ? args : metrics[config.metric].sources;
  const host = await sampleHost({ ...config, first, second });
  const task = await snapshot(recipe, host, examples);
  const response = await task.invoke({}, new AbortController().signal);
  if (response.isError) throw Error();
  console.log(JSON.stringify(response.structuredContent.findings, null, 2));
} catch {
  console.error(
    "Use a supported Studio recipe and compatible sample sources.\nnode --import tsx studio/replay.mjs RECIPE [FIRST SECOND]",
  );
  process.exitCode = 1;
}
