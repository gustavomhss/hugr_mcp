# Set up HuGR MCP by question

These client examples use the published 1.4.0 package. For the development version, use the [checkout launcher](../README.md#try-the-development-build) with the same diagnostic commands.

Start in a terminal with Node.js 22.12+, `npx` and a private directory. Choose a new absolute filename for each run. This command downloads v1.4.0 from GitHub Releases. You can also [verify and extract the package](experimental-package-readme.md#obtain-and-verify-the-package) and run its launcher with the same arguments.

```sh
mkdir -p -m 700 "$HOME/.hugr-mcp"
npx --yes --ignore-scripts --package=https://github.com/gustavomhss/hugr_mcp/releases/download/v1.4.0/hugr-mcp-1.4.0.tgz hugr-mcp --init "$HOME/.hugr-mcp/case.json"
```

**Never enter credentials in the wizard or chat.** Setup validates locally and prints only MCP client JSON to stdout. Prompts and required environment variable names go to stderr. The private file can contain resource identifiers and observations. The wizard creates it with mode `0600`, refuses overwrites and limits it to 1 MiB.

A durable installation or extracted package prints absolute paths to Node and the installed launcher. Keep both paths available. A temporary npx or dlx installation or a source checkout prints a pinned GitHub download command that may need network access.

## Try an incident without credentials

1. Enter `investigate`, then `demo`, then `all`. The wizard saves a synthetic case with six questions.
2. Review the plan in the same terminal. Look for six entries in `questions` and `providerAccess` set to `not_checked`. The Cloudflare source in `collection` reads local monitor observations.

```sh
npx --yes --ignore-scripts --package=https://github.com/gustavomhss/hugr_mcp/releases/download/v1.4.0/hugr-mcp-1.4.0.tgz hugr-mcp --investigation-plan "$HOME/.hugr-mcp/case.json"
```

3. For clients using `mcpServers`, merge the printed `hugr` entry into your existing configuration. Keep other servers intact. Use the wizard's actual absolute path in place of the example path below. For other formats, see [MCP client setup](clients.md).

```json
{
  "mcpServers": {
    "hugr": {
      "command": "npx",
      "args": [
        "--yes",
        "--ignore-scripts",
        "--package=https://github.com/gustavomhss/hugr_mcp/releases/download/v1.4.0/hugr-mcp-1.4.0.tgz",
        "hugr-mcp",
        "--investigate",
        "/absolute/private/case.json"
      ]
    }
  }
}
```

4. Reconnect and ask your agent to call `investigate_latency_spike` with `{"detail":"evidence"}`. Did the change in traffic mix explain the slowdown?

The [synthetic shop](showcase.md) uses a histogram. At the original route mix, p95 moved from **at most 100 ms** to **over 100 ms and at most 900 ms**. The histogram cannot tell a 1 ms increase from a much larger one. Coverage is partial. The timing alone cannot establish a cause.

## Find one diagnostic

Run the wizard again with `selection.json` in place of `case.json`. Choose `search` and type a few keywords such as `Stripe refunds`. The wizard ranks names, identifiers and descriptions from all 108 diagnostics locally. An exact tool name or ID returns a single match. Pick the tool by number, name or ID.

- For `stripe_refund_reconciliation`, enter an authorized charge ID or PaymentIntent ID. Choose test or live mode, then specify a connected account or press Enter for the key's own account. A PaymentIntent authorizes [finding its single captured charge](../packages/runtime/providers/stripe.md#single-captured-charge-by-paymentintent) at collection.
- For `vercel/deployment_failure_triage`, supply the team ID, choose `id` or `name`, and give the exact project identifier or name. Name lookup requires project access. Names can be reassigned. Use an ID to pin the project.
- Other diagnostics guide you through their provider schema. Select a variant by number, supply list lengths before items and answer yes or no for booleans. Review any automatic, inventory or account scope before confirming. Some options require independent evidence. Use [manual setup](../packages/runtime/providers/README.md#select-sources) for external files, history or complex imports.

At the preset prompt, type `help` to see the seven provider shortcuts or choose `catalog` to browse a provider and supply inline JSON. After each addition the wizard shows the MCP tool name, source ID and whether launch reads provider data. Press Enter at the preset prompt to save up to 38 distinct diagnostics. To monitor a second Stripe charge, rerun setup with a fresh private file and the other authorized charge. Give the second server a different name in your client. For a local `refunds_only` export use its charge alias and set `asOf` to its exact `observedAt` second.

## Build a case with your own resources

Choose `investigate` first, then `api` and one question. Supply a non-sensitive service alias, environment and UTC Unix seconds. Confirm the listed startup reads only if authorized. The wizard saves one investigation per API case.

| Choice | What to authorize |
| --- | --- |
| `revenue` | Stripe gross captures for one customer, currency and mode over two equal periods. |
| `cost` | Select AWS account and region, Vercel team or Supabase project, alone or together. AWS requires explicit Cost Explorer charge acceptance. Use closed UTC midnight boundaries up to 182 days for AWS or Vercel. Vercel measures Pacific calendar dates. Supabase reports current add-on prices only. |
| `deployment` | CloudWatch log group and Vercel project. Center equal windows on the change, up to 12 hours each side. Vercel reads production deployment history from the start through collection. For preview use [a local case](investigations.md#one-case-one-authorized-selection). |
| `latency` | Sentry project and CloudWatch millisecond metric with exact dimensions. Use an even count of 2–48 closed minutes within the last 14 days. |
| `latency+context` | The same API scope as `latency` plus local Supabase pool or Cloudflare monitor observations. Paste one source object per prompt as shown in a saved demo case. These inputs add no API reads. |
| `incident` | PagerDuty incident, its service lookup and current impacts, plus one Sentry issue. Choose an exclusive end after the expected collection time. Sentry ends at setup. A current observation cannot establish historical recovery. |
| `payment` | One Stripe PaymentIntent and one Sentry issue. Include intent creation and choose an end after expected launch so the Stripe cutoff fits. Sentry ends at setup time. |

Sentry issue samples may span environments and use a five-second timestamp tolerance. Keep issue windows within 14 days. Verify that aliases, provider scopes and dates describe the same case. See [investigations](investigations.md) for additional sources, statements, coverage and interpretation.

## Check your own data before connecting

Review the saved file. Supply the listed read-only credentials through the MCP host environment. To run a local check, replace `--init` and its path in the first command with the matching arguments below.

| File | Local check | MCP client launch |
| --- | --- | --- |
| Diagnostic selection | `--preflight "$HOME/.hugr-mcp/selection.json"` with the required environment | `--providers` |
| Investigation case | `--investigation-plan "$HOME/.hugr-mcp/case.json"` | `--investigate` |

Neither check tests provider permissions. Replace the demo entry with the wizard's new client entry and reconnect. API calls and any provider charges begin when the client launches the configured server. By default, reconnect to take a fresh snapshot.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| The terminal appears idle | Stdio servers wait for an MCP client. Run `--init`, `--preflight` or `--investigation-plan` in the terminal. |
| The wrong demo appears | The launcher flag `--demo` serves a Stripe refund. The wizard preset `demo` creates a queue diagnostic. Choose `investigate` first for the shop case. |
| `invalid_setup` or `invalid_config` | Check the path, JSON syntax and file type against the table above. Pass the saved file to the launcher. The printed `mcpServers` JSON belongs in the client. |
| `not_configured` | Check that the MCP host receives the listed variables. A terminal and a desktop app can have different environments. AWS reads also require AWS CLI v2 on the host's PATH. |
| A tool is missing or rejects arguments | Check the active server's `tools/list`. Reconnect after changing the selection and omit fields fixed by the host. See the [public contract](public-contract.md#discovery-and-results). |
