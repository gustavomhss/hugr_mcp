import { runScenario, scenarios } from "./pagerduty-rest.js";

for (const [scenario, script] of Object.entries(scenarios)) {
  const { display, reads } = await runScenario(script);
  console.log(JSON.stringify({ source: "synthetic", scenario, reads, display }));
  if (display.status !== "supported") process.exitCode = 1;
}
