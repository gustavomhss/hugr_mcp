// Deliberately selected acceptance host, separate from production discovery.
import { createPagerDutyGroupingObservationContext } from "@hugr/pagerduty/grouping-observation-pilot";
import { createPagerDutyGroupingCandidate } from "../candidates/pagerduty-grouping-observation.js";
import { errorResult, type LocalTool } from "../registry.js";
import { createLocalServer } from "../server.js";

export interface PagerDutyGroupingAcceptanceOptions {
  fetcher?: (request: Request) => Promise<Response>;
  onHttpAttempt?: (attempt: number) => void;
}

export function createPagerDutyGroupingAcceptanceHost(
  env: Readonly<Record<string, string | undefined>>,
  options: PagerDutyGroupingAcceptanceOptions = {},
) {
  const fetcher = options.fetcher ?? (request => fetch(request));
  let attempts = 0;
  let cancelSession = () => {};
  const context = createPagerDutyGroupingObservationContext(env, request => {
    // Invoke the selected transport before reporting its attempt, including a
    // synchronous throw. The observer receives only the incremental counter.
    const pending = (async () => fetcher(request))();
    const attempt = ++attempts;
    try {
      options.onHttpAttempt?.(attempt);
    } catch {
      cancelSession();
      // A failed receipt observer cannot leave a late response body retained.
      void pending.then(response => response.body?.cancel().catch(() => {}), () => {});
      throw Error("acceptance_counter_failed");
    }
    return pending;
  });
  if (context === null) throw Error("not_configured");
  cancelSession = () => context.session.close();
  const candidate = createPagerDutyGroupingCandidate(context);
  let invoked = false;
  const once: LocalTool = {
    ...candidate,
    async invoke(raw, signal) {
      if (invoked) return errorResult("acceptance_already_invoked");
      invoked = true;
      return candidate.invoke(raw, signal);
    },
  };
  const server = createLocalServer(new Map([[once.descriptor.name, once]]), { textMode: "json", maxActive: 1 });
  let closing: Promise<void> | undefined;
  function close(): Promise<void> {
    cancelSession();
    closing ??= Promise.resolve().then(() => server.close());
    return closing;
  }
  // Use public hooks so the SDK retains its transport/protocol cleanup.
  // Never replace transport.onclose after server.connect has installed it.
  server.onclose = cancelSession;
  server.onerror = () => { void close().catch(() => {}); };
  return { server, close };
}
