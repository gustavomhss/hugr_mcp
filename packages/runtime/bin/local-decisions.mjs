#!/usr/bin/env node
// Development candidate launcher only. Never accept file paths from MCP.
import { runLocalDecisions } from "./local-decisions-main.mjs";

await runLocalDecisions(() => import("tsx"), async () => {
  const { bundle } = await import("../studio/bundle.mjs");
  return bundle({ local: true });
});
