import { build } from "esbuild";
import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { browserInputs } from "./package-inputs.mjs";
import { diagnosticFields } from "../providers/composition/contracts.mjs";
import { makeSamples } from "./samples.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
export async function bundle({ site, local = false } = {}) {
  const samples = await makeSamples();
  const result = await build({
    absWorkingDir: here,
    entryPoints: ["app.mjs"],
    bundle: true,
    metafile: true,
    platform: "browser",
    format: "iife",
    write: false,
    define: {
      HUGR_DIAGNOSTICS: JSON.stringify(diagnosticFields()),
      HUGR_LOCAL: JSON.stringify(local),
      HUGR_SAMPLES: JSON.stringify(samples),
    },
  });
  const inputs = Object.keys(result.metafile.inputs);
  if (
    inputs.some(
      (path) =>
        path !== "<define:HUGR_SAMPLES>" && path !== "<define:HUGR_DIAGNOSTICS>" && !browserInputs.includes(path),
    ) ||
    result.warnings.length ||
    result.outputFiles.length !== 1 ||
    Object.values(result.metafile.outputs).some((out) => out.imports.length)
  )
    throw Error("Studio must use reviewed, self-contained browser sources");
  let shell = await readFile(here + "shell.html", "utf8");
  let style = await readFile(here + "studio.css", "utf8");
  if (local) style += await readFile(here + "live.css", "utf8");
  if (site) {
    const logo = (await readFile(site + "/folio/lockup.svg")).toString(
      "base64",
    );
    const file = (await readdir(site + "/assets")).find((f) =>
      /^inter-latin-wght-normal-[\w-]+\.woff2$/.test(f),
    );
    if (!file) throw Error("Missing Inter variable font");
    const font = (await readFile(site + "/assets/" + file)).toString("base64");
    shell = shell
      .replace('href="https://humangr.com/tools/mcp"', 'href="/tools/mcp"')
      .replace(
        ">HuGR</a>",
        '><img width="92" height="31" alt="HuGR" src="data:image/svg+xml;base64,' +
          logo +
          '"></a>',
      );
    style +=
      "@font-face{font-family:Inter;src:url(data:font/woff2;base64," +
      font +
      ') format("woff2");font-weight:100 900;font-display:swap}';
  }
  return shell
    .replace("/*STYLES*/", () => style)
    .replace("/*SCRIPT*/", () =>
      result.outputFiles[0].text.replaceAll(/<\/script/gi, "<\\/script"),
    );
}
