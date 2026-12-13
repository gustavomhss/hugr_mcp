#!/usr/bin/env node
// Fixed test host. Resolve the production loader from this installed location,
// so an unrelated client's cwd cannot select another loader or fixture module.
try {
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major < 22 || (major === 22 && minor < 12)) throw Error("unsupported_node");
  await import("tsx");
  await import("./pagerduty-grouping-fixture-server.ts");
} catch {
  process.stderr.write("PagerDuty grouping fixture startup failed.\n");
  process.exitCode = 1;
}
