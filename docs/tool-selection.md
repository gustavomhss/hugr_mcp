# Select tools at startup

An MCP client can expose a chosen subset of the qualified offline tools by passing repeatable `--tool NAME` arguments to the existing stdio entrypoint. This keeps a client that needs one or a few tools from receiving every descriptor during discovery. Starting without arguments preserves the complete 108-tool registry.

This document covers the repeatable `--tool` form. It cannot be combined with `--catalog`, `--tools` or `--provider`. The [provider and comma-separated previews](../packages/runtime/README.md#provider-and-comma-separated-previews) have their own syntax. The measurements below describe the original exact-name selection revision.

This block changes startup selection. It does not qualify a new design, collect provider observations, normalize snapshot inputs or change any tool's analysis. The [utility48 comparison](../benchmarks/utility48/RESULTS.md) remains a valid negative result for its measured product and sessions.

## Configure the client

From a source checkout, select one tool with:

```sh
node /absolute/path/to/hugr_mcp/packages/runtime/bin/hugr-mcp.mjs \
  --tool stripe_payment_attempt_outcome_snapshot
```

Use the same arguments after the extracted archive's entrypoint:

```sh
node /absolute/path/to/package/bin/hugr-mcp.mjs \
  --tool stripe_payment_attempt_outcome_snapshot
```

Repeat `--tool` for several exact names. This example selects the three snapshots examined in utility48:

```json
{
  "mcpServers": {
    "hugr-mcp": {
      "command": "/absolute/path/to/node",
      "args": [
        "/absolute/path/to/package/bin/hugr-mcp.mjs",
        "--tool", "stripe_payment_attempt_outcome_snapshot",
        "--tool", "pd_dependency_reachability_snapshot",
        "--tool", "vercel_route_configuration_comparison_snapshot"
      ]
    }
  }
}
```

For a checkout installation, replace only the entrypoint path with the checkout launcher shown above. See [runtime installation](../packages/runtime/README.md) and [archive installation](distribution.md) for their respective requirements.

## Startup contract

| Arguments or behavior | Contract |
| --- | --- |
| No arguments | Expose all 108 qualified tools, preserving existing behavior. |
| One or more `--tool NAME` pairs | Validate the full qualified registry, then expose exactly the requested names. |
| `--catalog` alone | Print the unchanged global lifecycle catalog and exit; selection never changes canonical inventory. |
| Missing or empty name | Reject startup. |
| Duplicate or unknown name | Reject startup; do not silently deduplicate or fall back to all tools. |
| Unsupported argument, alias or wildcard | Reject startup. Use the exact MCP name as a separate argument after `--tool`. |
| `--catalog` combined with `--tool` | Reject startup. |
| `--catalog --provider ID` or `--catalog --tools NAME,NAME` | Preview one filter and exit. Omit `--catalog` to serve that subset. |
| Startup failure | Do not echo supplied arguments in the error. |
| `tools/list` | Return complete selected descriptors in the existing alphabetical order, independent of selection order. |
| `tools/call` | Only selected names are available; excluded names receive the existing unknown-tool error. |
| Changing selection | Restart the server with the new arguments. There is no per-call or dynamic selection API. |

The full registry check runs before selection, so selecting one tool cannot hide a mismatch between the canonical inventory and registered implementations. A selected descriptor retains the same name, description, annotations, input schema and output schema as the default session. Schemas are not shortened or removed to make discovery smaller.

The selected tools keep their existing inputs, validation, findings and errors. Scored `hugr/1` output and complete `hugr/unscored/1` findings remain available in JSON and Summary text modes. The limit remains **20,000 UTF-8 bytes per canonical scored envelope or complete unscored outer record**. It does not apply to the entire MCP response, which may contain both text and structured evidence, or to the discovery descriptor collection.

## Finite acceptance scope

The change is ready for integration when independent review and required Linux CI establish all of the following for the reviewed tree:

1. Default startup retains exact discovery parity with the 108 qualified entries and their complete descriptors; the global catalog stays unchanged.
2. Single-tool and three-tool startup return only the requested complete descriptors in the existing order. A selected tool remains callable, and an excluded qualified name is rejected.
3. Missing, empty, duplicate, unknown and unsupported selections, including `--tool` combined with `--catalog`, fail without echoing supplied arguments. A full-registry inconsistency remains an error before selection.
4. The checkout and extracted standalone archive exercise the same selection behavior through the actual stdio entrypoint and official MCP client. The existing default installation matrix still checks 108 scored and 108 unscored cases plus three distinction cases in both text modes.
5. The same selected observations retain their complete canonical findings and text-mode behavior. No legacy handler, live integration or pending design becomes registered.
6. Discovery measurements identify the exact logical JSON objects with byte counts and hashes, with descriptor equality checked separately. The tested archive and implementation tree are bound to the CI and merge receipt.

These checks cover the changed startup and distribution paths. They reuse the completed offline qualification and do not reopen batch46 or rerun the utility48 model consumers.

## Discovery measurement

The measured comparison uses the UTF-8 size of the serialized logical `tools/list` result with complete descriptors. The [local receipt](../evidence/runtime/tool-selection49.json) records exact payload hashes, production input hashes, checks and the extracted archive identity. The checkout's default discovery was also compared byte for byte with the retained prior product: all 108 descriptors remain identical.

| Startup selection | Discovered tools | Logical discovery JSON bytes | Reduction from default | Complete descriptor parity |
| --- | ---: | ---: | ---: | --- |
| Default | 108 | 1,762,362 | 0% | Exact prior-product parity |
| Payment-attempt outcome | 1 | 11,204 | 99.36% | PASS |
| Dependency reachability | 1 | 13,749 | 99.22% | PASS |
| Route configuration comparison | 1 | 25,109 | 98.58% | PASS |
| Those three together | 3 | 50,040 | 97.16% | PASS |

These observations came from the new extracted archive through the official MCP client. The focused checkout test also passed. Selection checks include nine scored and nine unscored calls, ten rejected calls to excluded or legacy names, and eleven invalid startup configurations. Both text modes retain complete canonical evidence; only the scored generation timestamp is normalized when comparing separate calls.

The required Linux checkout and distribution jobs execute the same helper, reusing the existing default matrix's observations. Their receipts include these discovery counts and hashes. The implementation PR binds the complete CI result, tested archive and merged tree; this local record does not predeclare that later gate.

The measurement excludes requests, JSON-RPC framing, process startup, tool invocation and model tokenization. It establishes smaller discovery for an explicitly configured subset. It does not measure latency, model cost, input-preparation work or answer quality. The historical utility48 archive and replay continue to describe their original product independently.
