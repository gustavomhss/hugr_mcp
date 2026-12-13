#!/usr/bin/env node
// Resolve the production loader from this installed workspace, never cwd.
try {
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major < 22 || (major === 22 && minor < 12)) throw Error("unsupported_node");
  await import("tsx");
  const { pagerDutyGroupingAcceptanceMain } = await import("../src/acceptance/pagerduty-grouping-capture.ts");
  await pagerDutyGroupingAcceptanceMain();
} catch {
  process.stderr.write("PagerDuty grouping capture startup failed.\n");
  process.exitCode = 1;
}
