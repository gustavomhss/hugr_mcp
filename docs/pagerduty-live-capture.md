# Capture one PagerDuty candidate execution

This checkout-only command prepares a reviewable capture of the existing [PagerDuty grouping candidate](pagerduty-grouping-session.md). It uses the official MCP client and the same session, adapter, findings validator and stdio runtime already accepted in [PR #64](https://github.com/gustavomhss/hugr_mcp/pull/64). It does not add a production registration or change the public offline archive.

**No live account was available for the delivery of this command.** Its orchestration is verified with explicitly synthetic HTTP responses. Live acceptance remains `NOT_RUN`; utility of the current REST/report contract remains `NOT_MEASURED`. The [capture evidence](../evidence/pagerduty/service_grouping_live_capture.md) and [utility applicability review](../evidence/agent-utility/pagerduty-current-contract-review.md) keep those limits separate from implementation and installation results.

## Prepare the checkout without provider access

Use Node.js 22.12 or newer and the repository's pinned package manager. In a clean checkout:

```sh
corepack pnpm --filter @hugr/mcp-runtime... install --prod --frozen-lockfile
node packages/runtime/bin/pagerduty-grouping-acceptance.mjs --preflight
```

Omitting arguments has the same non-live behavior as `--preflight`. Preflight validates the four documented configuration variables through the existing session factory. It does not start an MCP child process, invoke a tool or make a provider request. Its output reports configuration status without printing variable values, and keeps live acceptance as not run. Invalid arguments fail before provider access.

## Run once against an authorized service

The host requires the same four variables as the session:

| Variable | Purpose |
| --- | --- |
| `HUGR_PAGERDUTY_API_TOKEN` | Operator-owned read credential |
| `HUGR_PAGERDUTY_REGION` | Explicit `us` or `eu` |
| `HUGR_PAGERDUTY_SERVICE_ID` | One authorized service ID |
| `HUGR_PAGERDUTY_SERVICE_NAME` | Exact expected name for that ID |

Supply the credential through the host environment, not a command-line argument or a committed file. There is no new account discovery, service search or endpoint override. Configuration validation alone does not prove that a credential has access or that the feature is available.

After configuring an authorized service, choose a new output directory:

```sh
node packages/runtime/bin/pagerduty-grouping-acceptance.mjs \
  --live --output-dir /absolute/path/to/new-pagerduty-capture
```

The destination must be new; the command does not overwrite an earlier capture. It validates configuration and prepares the destination before starting provider work. Files are local, with owner-only permissions. The command does not upload captures or publish them to GitHub.

The runner discovers the isolated tool, checks the advertised contract and makes one `callTool` invocation with `{}`. It forwards only the four selected provider variables alongside the SDK's safe platform defaults; it does not forward the whole environment or loader overrides. The fixed child launcher resolves its dependencies relative to its installed location, so an unrelated working directory does not select another loader.

The host uses a one-entry map and the existing runtime. It admits only one invocation attempt; a later attempt receives `acceptance_already_invoked` without another read. The existing `maxActive: 1` rule takes precedence during an overlapping call and returns `busy`. The runner itself never makes a second invocation, retries a result, or compares two live calls for JSON/Summary parity. That representation parity already has frozen-data evidence; a real configuration may change between reads.

Existing session limits remain: at most six GETs, at most four setting pages, five seconds per HTTP request, one MiB per response and six MiB for the programmatic session result. The MCP adapter still admits the complete canonical object at 20,000 UTF-8 bytes or returns `payload_too_large` atomically. Shutdown, cancellation and deadlines close the client and session.

## Files and interpretation

| File | Contents |
| --- | --- |
| `result.json` | The complete MCP result that was actually received, including an MCP error if that was the response. No findings are trimmed or reconstructed. |
| `receipt.json` | Execution mode, source and runtime identification, observed states, HTTP-attempt count, sizes and the SHA-256 of the exact result-file bytes. |

If no MCP response was received, the failure receipt has no result hash and the command does not invent `result.json`. An already received result remains evidence even if a later verification fails. A failed or partial capture is not retried automatically.

The receipt separates an observation report, an MCP error and a capture failure. A valid report whose answer is `service_unavailable`, `list_incomplete` or another unresolved state does not become live acceptance. An overflow error is safe publication behavior, but it delivers no configuration report. Neither condition proves that the operator's question was answered.

`canonicalBytes` measures the complete observation wrapper, when present. `resultBytes` measures the exact serialized SDK result saved in `result.json`; it includes duplicated text and structured evidence but excludes stdio framing and requests. These measurements are not token counts or a latency comparison. HTTP attempts count actual calls to the selected fetch transport, including failed attempts, without logging headers, URLs, raw bodies or cursors.

The full result retains the service identity and accepted source projections under the existing contract. The receipt's observation summary contains resource kinds and states, without copying those identities or credentials. Standard output is a compact receipt, not the findings. Source commit/tree/dirty metadata identifies the local checkout when Git is available; it is not an independent attestation of the operator's environment, and missing metadata is reported explicitly.

## Acceptance and utility remain review decisions

A live capture labels live acceptance `not_assessed`. A synthetic capture labels it `not_run`, even when the complete orchestration succeeds. Utility remains `not_measured` in both cases. The command never changes catalog lifecycle, publishes a release, registers a tool in production or decides that a valid MCP response proves operational usefulness.

A reviewer can determine which paths the live capture actually exercised: service lookup, list pages, setting detail, complete absence, a recognized strategy or an explicit gap. A single account without pagination or a particular strategy cannot establish those unobserved live paths. Preserve the synthetic regression evidence for those behaviors rather than changing account resources to manufacture test cases.

The earlier normalized model studies remain historical evidence. The current host already knows the service ID and returns all accepted observations. A future utility comparison must give its conventional path that same known scope and allow competent batching or programmatic read sequences; it must count fallback and overflow as operator outcomes. See the [current-contract review](../evidence/agent-utility/pagerduty-current-contract-review.md).
