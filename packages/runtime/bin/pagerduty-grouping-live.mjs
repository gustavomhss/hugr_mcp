#!/usr/bin/env node
// Opt in before loading the transport or reading provider configuration.
const startupFailure = () => {
  process.stderr.write("PagerDuty grouping acceptance startup failed.\n");
  process.exitCode = 1;
};
if (process.argv.length !== 3 || process.argv[2] !== "--live") {
  startupFailure();
} else {
  try {
    const [major, minor] = process.versions.node.split(".").map(Number);
    if (major < 22 || (major === 22 && minor < 12)) throw Error("unsupported_node");
    // Resolve the installed loader from this file, independently of cwd.
    await import("tsx");
    await import("../src/acceptance/pagerduty-grouping-entry.ts");
  } catch {
    startupFailure();
  }
}
