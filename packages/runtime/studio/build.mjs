import { writeFile } from "node:fs/promises";
import { bundle } from "./bundle.mjs";
const [dest, site] = process.argv.slice(2);
if (!dest) throw Error("Specify the output HTML filename");
await writeFile(dest, await bundle({ site }));
