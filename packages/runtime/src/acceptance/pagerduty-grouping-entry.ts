import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createPagerDutyGroupingAcceptanceHost } from "./pagerduty-grouping-host.js";

// No ambient credential discovery or caller-selectable scope. The launcher
// requires explicit --live before importing this entrypoint.
const host = createPagerDutyGroupingAcceptanceHost({
  HUGR_PAGERDUTY_API_TOKEN: process.env.HUGR_PAGERDUTY_API_TOKEN,
  HUGR_PAGERDUTY_REGION: process.env.HUGR_PAGERDUTY_REGION,
  HUGR_PAGERDUTY_SERVICE_ID: process.env.HUGR_PAGERDUTY_SERVICE_ID,
  HUGR_PAGERDUTY_SERVICE_NAME: process.env.HUGR_PAGERDUTY_SERVICE_NAME,
}, {
  onHttpAttempt: attempt => {
    process.stderr.write("HUGR_PAGERDUTY_HTTP_ATTEMPT " + JSON.stringify({ attempt }) + "\n");
  },
});

let stopping: Promise<void> | undefined;
function detach() {
  process.stdin.off("end", onEnd);
  process.off("SIGINT", onInterrupt);
  process.off("SIGTERM", onTerminate);
}
function stop() {
  detach();
  stopping ??= host.close();
  return stopping;
}
function finish() { void stop().catch(() => { process.exitCode = 1; }); }
function onEnd() { finish(); }
function onInterrupt() { process.exitCode = 130; finish(); }
function onTerminate() { process.exitCode = 143; finish(); }

const onClose = host.server.onclose;
host.server.onclose = () => { onClose?.(); detach(); };
const onError = host.server.onerror;
host.server.onerror = error => {
  process.exitCode = 1;
  onError?.(error);
  finish();
};

try {
  await host.server.connect(new StdioServerTransport());
  process.stdin.once("end", onEnd);
  process.once("SIGINT", onInterrupt);
  process.once("SIGTERM", onTerminate);
  // The stream may already have ended while the transport was starting.
  if (process.stdin.readableEnded) await stop();
} catch {
  await stop().catch(() => {});
  throw Error("pagerduty_acceptance_startup_failed");
}
