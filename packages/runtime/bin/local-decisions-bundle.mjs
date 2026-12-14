// Native bundle entry: the build resolves the same TypeScript modules ahead of time.
import { readFile } from "node:fs/promises";
import { runLocalDecisions } from "./local-decisions-main.mjs";

await runLocalDecisions(undefined, () => readFile(new URL("./studio.html", import.meta.url), "utf8"));
