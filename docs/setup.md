# Set up HuGR MCP by question

Use Node.js 22.12+ and a private directory. Choose a new filename for each run. This command downloads the release candidate and starts the wizard. To avoid a download, use the [verified extracted package](experimental-package-readme.md) and run its launcher with the same arguments.

```sh
mkdir -p -m 700 "$HOME/.hugr-mcp"
npx --yes --ignore-scripts --package=https://github.com/gustavomhss/hugr_mcp/releases/download/v1.0.0-rc.2/hugr-mcp-experimental-1.0.0-rc.2.tgz hugr-mcp-experimental --init "$HOME/.hugr-mcp/case.json"
```

**Try an incident offline.** At the three prompts enter `investigate`, `demo`, then `all`. The wizard saves a synthetic case and prints an MCP client entry. Merge the `hugr` entry under your client's `mcpServers` and reconnect. Ask your agent to call `investigate_latency_spike` with `{}` and explain what changed after controlling for the traffic mix. Adjusted p95 rises from 100 ms to 900 ms. The example uses inline records, including local monitor observations, and requires no provider credentials.

## Find one diagnostic

Run the wizard with a new absolute path. Choose `search` and type a few keywords such as `Stripe refunds`. The wizard ranks matching names, identifiers and descriptions from all 108 diagnostics locally. Pick the tool by number, name or ID.

- For `stripe_refund_reconciliation`, enter an authorized charge ID or PaymentIntent ID. Choose test or live mode, then specify a connected account or press Enter for the key's own account. A PaymentIntent authorizes [finding its single captured charge](../packages/runtime/providers/stripe.md#single-captured-charge-by-paymentintent) at collection.
- For `vercel/deployment_failure_triage`, supply the team ID, choose `id` or `name`, and give the exact project identifier or name. Name lookup requires project access. Names can be reassigned. Use an ID to pin the project.
- Other diagnostics guide you through their provider schema. Select a variant by number, supply list lengths before items and answer yes or no for booleans. Review any automatic, inventory or account scope before confirming. Some options require independent evidence. Use [manual setup](../packages/runtime/providers/README.md#select-sources) for external files, history or complex imports.

Press Enter after your last diagnostic to save up to 38 in one selection. The seven provider shortcuts and the advanced `catalog` JSON path remain available. The separate `demo` shortcut creates a local queue example.

## Build a case with your own resources

Choose `investigate` first, then `api` and one question. Supply a non-sensitive service alias, environment and UTC Unix seconds. Confirm the listed startup reads only if authorized. The wizard saves one investigation per API case.

| Choice | What to authorize |
| --- | --- |
| `revenue` | Stripe gross captures for one customer, currency and mode over two equal periods. |
| `cost` | Select AWS account and region, Vercel team or Supabase project, alone or together. AWS requires explicit Cost Explorer charge acceptance. Use closed UTC midnight boundaries up to 182 days for AWS or Vercel. Vercel measures Pacific calendar dates. Supabase reports current add-on prices only. |
| `deployment` | CloudWatch log group and Vercel project. Center equal windows on the change, up to 12 hours each side. Vercel reads production deployment history from the start through collection. For preview use [a local case](investigations.md#one-case-one-authorized-selection). |
| `latency` | Sentry project and CloudWatch millisecond metric with exact dimensions. Use an even count of 2–48 closed minutes within the last 14 days. |
| `incident` | PagerDuty incident, its service lookup and current impacts, plus one Sentry issue. Current impacts cannot establish historical recovery. |
| `payment` | One Stripe PaymentIntent and one Sentry issue. Include intent creation and choose an end after expected launch so the Stripe cutoff fits. Sentry ends at setup time. |

Sentry issue samples may span environments and use a five-second timestamp tolerance. Keep issue windows within 14 days. Verify that aliases, provider scopes and dates describe the same case. See [investigations](investigations.md) for additional sources, statements, coverage and interpretation.

## Before connecting

The wizard checks configuration locally. It never looks up credentials or contacts providers. Prompts and credential variable names go to stderr. Only the client entry goes to stdout. The new file uses exclusive creation with mode `0600` and a 1 MiB limit. Keep it private. Never paste secrets into the wizard or chat.

Review the file and use `--investigation-plan /absolute/path/to/case.json` for cases. Use `--preflight /absolute/path/to/selection.json` for ordinary selections with the required environment configured. Neither command tests provider permissions. Provide only the listed read-only credentials through your host environment. API calls and any provider charges begin when the client launches the configured server. Reconnect to take a new snapshot.
