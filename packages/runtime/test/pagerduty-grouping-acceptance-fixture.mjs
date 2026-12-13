#!/usr/bin/env node
// Fixed synthetic subprocess only. Public capture commands cannot select it.
try {
  await import("tsx");
  await import("./pagerduty-grouping-acceptance-fixture.ts");
} catch {
  process.stderr.write("PagerDuty grouping synthetic capture failed.\n");
  process.exitCode = 1;
}
