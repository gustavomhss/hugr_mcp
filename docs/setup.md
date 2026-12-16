# Set up HuGR MCP by question

## Try an incident without credentials

Use **Node.js 22.12+**. From the [extracted 2.0.0-rc.2 package](experimental-package-readme.md#obtain-and-verify-the-package), run the following commands. From a [prepared source checkout](../README.md), substitute `node packages/runtime/bin/local-decisions.mjs` for `node bin/hugr-mcp.mjs` throughout.

```sh
mkdir -p -m 700 "$HOME/.hugr-mcp"
node bin/hugr-mcp.mjs --init "$HOME/.hugr-mcp/case.json"
```

1. Type **`shop`** and press Enter. This creates the same six synthetic investigations as `investigate` → `demo` → `all`. For just one question, choose `investigate` → `demo` → `latency`.
2. Merge the printed `hugr` entry into your client's `mcpServers`, keeping any other servers intact. For other formats see [MCP client setup](clients.md). Keep the printed Node executable and launcher paths available. A temporary npx or dlx installation can instead print a pinned download command that requires a published release.
3. Reconnect and try this prompt.

> Call `investigate_latency_spike` with `{}`. Did a shift in traffic explain the slowdown? Check your answer with `{"detail":"evidence"}` and report the limits of the measurement.

The [synthetic shop](showcase.md) uses a histogram. At the original route mix, p95 moved from **at most 100 ms** to **over 100 ms and at most 900 ms**. The histogram cannot tell a 1 ms increase from a much larger one. Coverage is partial. The timing alone cannot establish a cause.

To inspect the case locally before connecting, run the following command. Look for six entries in `questions` for the full shop case and `providerAccess` set to `not_checked`. The Cloudflare source in `collection` uses local monitor observations.

```sh
node bin/hugr-mcp.mjs --investigation-plan "$HOME/.hugr-mcp/case.json"
```

## Find one diagnostic

**Never enter credentials in setup or chat.** Setup makes no provider requests. Only the MCP client JSON goes to stdout. Prompts and environment variable names go to stderr. The private selection file can contain resource identifiers and observations. Setup creates it with mode `0600`, refuses overwrites and limits it to 1 MiB. Choose a fresh absolute path in a trusted directory.

```sh
node bin/hugr-mcp.mjs --init "$HOME/.hugr-mcp/selection.json"
```

Try a single refund. Enter **`stripe_refund_reconciliation`** at the preset prompt, then your authorized test charge ID, `test`, and the connected account ID if applicable. Press Enter for the key's own account. Press Enter again to save. Review the selection and provide a restricted `STRIPE_SECRET_KEY` in your MCP host. The server reads that charge and its refunds on launch. Ask the agent to call `stripe_refund_reconciliation` with `{}` and check the confirmed and pending totals against coverage.

If you know the question, choose `search` and type a few keywords such as `Stripe refunds`. Search ranks all 108 diagnostics locally and shows up to five matches first. Type `more` for the rest. Pick a tool by number, name or ID. You can also type an exact diagnostic name or ID directly at the preset prompt.

| Collection option | What to prepare |
| --- | --- |
| Direct | Authorized scope, read-only access and any filters or thresholds. For example, the `aws` shortcut reads regional Lambda inventory and peer reservations. Use an explicit function list instead if that scope is too broad. |
| Hybrid | Provider access plus independent evidence. For example, `vercel_canary_stable_references` needs the approved revisions. A deployment read alone cannot establish approval. |
| Local | Your own records. The queue `demo` supplies a synthetic ledger and needs no Cloudflare access. |

A result can list several modes. Choose the variant that fits the evidence you have. [Automatic collection](automatic-collection.md) describes the additional API options and their limits. A direct variant can answer a narrower question.

- For `stripe_refund_reconciliation`, enter an authorized charge ID or PaymentIntent ID. Choose test or live mode, then specify a connected account or press Enter for the key's own account. A PaymentIntent authorizes [finding its single captured charge](../packages/runtime/providers/stripe.md#single-captured-charge-by-paymentintent) at collection.
- For `vercel/deployment_failure_triage`, supply the team ID, choose `id` or `name`, and give the exact project identifier or name. Name lookup requires project access. Names can be reassigned. Use an ID to pin the project.
- Other diagnostics guide you through their provider schema. Select a variant by number, answer yes or no for booleans and choose how to enter each list. Review any automatic, inventory or account scope before confirming. Some options require independent evidence. Use [manual setup](../packages/runtime/providers/README.md#select-sources) for external files, history or complex imports.

At an **item count** prompt, enter a number to answer one item at a time, paste a JSON array on one line or type `@/absolute/path.json` to import a list. These options also work for lists inside other fields. For large lists, use a file to avoid terminal line limits.

For example, select `stripe_destination_delivery_trend` and the first variant. At `options.attempts`, enter `@/home/me/private/attempts.json`. The file contains the array itself. Use JSON booleans such as `true` in the array.

```json
[{"destination":"shop","delivery":"order1","started":1699999800,"at":1699999803,"success":true}]
```

Use a trusted regular UTF-8 file up to 1 MiB. Setup checks the list against the same provider rules as individual answers and saves a copy inside your private selection. It does not save the import path or reread that file at launch. Keep credentials out of the list. The saved selection must also fit within 1 MiB.

At the preset prompt, type `help` to see the seven provider shortcuts or choose `catalog` to browse a provider and supply inline JSON. After each addition the wizard shows the MCP tool name, source ID and whether launch reads provider data. Press Enter at the preset prompt to save up to 38 distinct diagnostics. To monitor a second Stripe charge, rerun setup with a fresh private file and the other authorized charge. Give the second server a different name in your client. For a local `refunds_only` export use its charge alias and set `asOf` to its exact `observedAt` second.

## Build a case with your own resources

Run `--init` with a new private path. Choose `investigate` first, then `api` and one question. Supply a non-sensitive service alias, environment and UTC Unix seconds. Confirm the listed startup reads only if authorized. The wizard saves one investigation per API case.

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
| The wrong demo appears | The launcher flag `--demo` serves a Stripe refund. The wizard preset `demo` creates a queue diagnostic. Choose `shop` first for all six investigations. |
| `invalid_setup` or `invalid_config` | Check the path, JSON syntax and file type against the table above. Pass the saved file to the launcher. The printed `mcpServers` JSON belongs in the client. |
| `not_configured` | Check that the MCP host receives the listed variables. A terminal and a desktop app can have different environments. AWS reads also require AWS CLI v2 on the host's PATH. |
| A tool is missing or rejects arguments | Check the active server's `tools/list`. Reconnect after changing the selection and omit fields fixed by the host. See the [public contract](public-contract.md#discovery-and-results). |
