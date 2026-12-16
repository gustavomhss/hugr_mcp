// Native bundle entry: the build resolves the same TypeScript modules ahead of time.
import { runLocalDecisions } from "./local-decisions-main.mjs";

await runLocalDecisions();
