# HuGR MCP

**Give your AI agent 108 read-only diagnostics for payments, infrastructure and incidents.** HuGR runs on your machine as a Model Context Protocol (MCP) server. It gathers the records you authorize, calculates the answer and shows where evidence is missing.

For example, a lower p95 can hide slower routes when the mix of requests changes. In the [Sentry example](packages/runtime/providers/README.md#try-an-operator-question), reported latency falls from 100 ms to 50 ms. Holding traffic mix constant reveals an increase to 200 ms. Your agent gets both measurements and the affected route.

[Download the beta](https://github.com/gustavomhss/hugr_mcp/releases/tag/v0.2.0-beta.2) · [Setup guide](docs/experimental-package-readme.md) · [Offline preview](docs/releases/v0.1.0.md) · [MIT license](LICENSE)

## Start here

Try a synthetic Stripe refund with **Node.js 22.12+**, `npx` and an MCP client that supports stdio. No credentials or checkout required. Add this server to your client's MCP configuration, then reconnect.

```json
{
  "mcpServers": {
    "hugr": {
      "command": "npx",
      "args": [
        "--yes",
        "--ignore-scripts",
        "--package=https://github.com/gustavomhss/hugr_mcp/releases/download/v0.2.0-beta.2/hugr-mcp-experimental-0.2.0-beta.2.tgz",
        "hugr-mcp-experimental",
        "--demo"
      ]
    }
  }
}
```

Try this prompt in your MCP client.

> Call `stripe_refund_reconciliation` with `{"chargeId":"demo_charge","asOf":1700000100}`. How much was refunded, how much is pending, and what failed?

Of the **$10.00 captured**, **$3.50** was refunded, **$2.00** is pending and a **$4.50** refund failed. You can check each item in `findings.answer.rows`. The demo uses local data and never contacts Stripe.

## Investigate an incident across providers

[Try six investigations in beta 2](docs/investigations.md) with a [synthetic incident](https://github.com/gustavomhss/hugr_mcp/releases/download/v0.2.0-beta.2/investigation.json). Ask whether latency rose for the same mix of routes, which services were affected or why payments failed. The report separates observed changes from possible explanations.

For revenue and cost comparisons, start with the [API example](https://github.com/gustavomhss/hugr_mcp/releases/download/v0.2.0-beta.2/investigation-apis.json). [Direct billing reads](docs/investigations.md#direct-billing-reads) are opt-in. Statements are optional.

## Connect your own data

Run the setup wizard in a terminal. Choose an unused filename in a private directory. The command fetches the versioned package from GitHub Releases. You can also [verify and run the archive directly](docs/experimental-package-readme.md#obtain-and-verify-the-package).

```sh
mkdir -p -m 700 "$HOME/.hugr-mcp"
npx --yes --ignore-scripts --package=https://github.com/gustavomhss/hugr_mcp/releases/download/v0.2.0-beta.2/hugr-mcp-experimental-0.2.0-beta.2.tgz hugr-mcp-experimental --init "$HOME/.hugr-mcp/selection.json"
```

1. Pick a provider and the resources your agent may inspect. Press Enter after your last selection.
2. Provide the listed read-only credentials through your MCP host's environment. Keep secrets out of the selection file and chat.
3. Replace the demo configuration with the client snippet printed by the wizard. Reconnect to collect the first snapshot.

| Ask your agent | Guide |
| --- | --- |
| Which refunds succeeded or still need action? | [Stripe](packages/runtime/providers/stripe.md) |
| Would a proposed Lambda reservation leave enough regional capacity? | [AWS metrics](packages/runtime/providers/aws-metrics.md) · [AWS records](packages/runtime/providers/aws-records.md) |
| Did latency rise for the same mix of routes? | [Sentry](packages/runtime/providers/sentry.md) |
| Through which service does A depend on D? | [PagerDuty](packages/runtime/providers/pagerduty.md) |
| How close is the latest recovery point to the incident? | [Supabase](packages/runtime/providers/supabase.md) |
| Did the canary and stable deployments match the approved revisions? | [Vercel](packages/runtime/providers/vercel.md) |
| Which DNS records differ from the approved plan? | [Cloudflare](packages/runtime/providers/cloudflare.md) |

Choose up to 38 sources per process. The client sees only the selected diagnostics. By default each call uses the startup snapshot. [Opt in to refresh on demand and isolate provider failures](docs/experimental-package-readme.md#refresh-and-provider-isolation), or [collect once and replay an encrypted batch](packages/runtime/providers/history.md). AWS collection requires AWS CLI v2. Your provider may charge for requests.

## Project status

- **[v0.2.0-beta.2](docs/releases/v0.2.0-beta.2.md)** covers 108 operational questions. [82 have an API mode and 26 use local inputs only](packages/runtime/providers/contracts/README.md). Some API modes also need independent evidence such as an approved plan or export. Provider tests use simulated responses reviewed against official references. Live account compatibility remains unverified.
- **[v0.1.0](https://github.com/gustavomhss/hugr_mcp/releases/tag/v0.1.0)** remains available for the 108 qualified offline snapshots. You supply observations. The [beta and offline tools](docs/experimental-distribution.md) share inventory IDs but have different names and contracts. Existing offline configurations stay unchanged.

HuGR MCP is free and self-hosted. You can use it without Orchestra, a HuGR account, a hosted gateway or mandatory telemetry. Diagnostics never execute remediation. Review the reported coverage and the [security policy](SECURITY.md) before using sensitive data.

## Explore and contribute

- [Historical-design expansion candidates](docs/expansion-candidates.md) — staged checkout-only tools, distinct from both releases.

- [Run 108 simulated questions](packages/runtime/providers/README.md#try-an-operator-question), [try Stripe over stdio](packages/runtime/providers/stripe.md#current-refund-status) or [automate recurring questions](packages/runtime/providers/README.md#automate-recurring-questions).
- Review the [architecture](docs/architecture.md), [tool standard](docs/tool-standard.md), [qualification workflow](docs/qualification-workflow.md) and [roadmap](docs/roadmap.md).
- See [CONTRIBUTING.md](CONTRIBUTING.md) for development and [the canonical catalog](catalog/inventory.json) for implementation status.

### Historical qualification receipts

[Earlier reviews and CI records](docs/history-offline.md) preserve the offline qualification history and [provenance](docs/provenance.md). See the [foundation gates](docs/foundation-gates.md), [offline distribution](docs/distribution.md), [inventory reconciliation](docs/inventory-status.md), [protocol migration](docs/protocol-migration.md) and [unscored evidence](docs/unscored-evidence.md). The [seven paired offline tasks](benchmarks/utility48/RESULTS.md) showed equal accuracy and higher recorded costs with HuGR available. The beta has no established performance advantage.

## Development — foundation only

Use Node.js 22.12+ and pnpm 10.32.1.

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm check
```

## Local installation (source checkout)

For the beta, use the [provider launcher](packages/runtime/providers/README.md). The following steps prepare the offline runtime and print its catalog. See [offline tool selection](docs/tool-selection.md) to limit the catalog.

```sh
corepack enable
pnpm --filter @hugr/mcp-runtime... install --prod --frozen-lockfile
node packages/runtime/bin/hugr-mcp.mjs --catalog
```

Use an absolute path to `packages/runtime/bin/hugr-mcp.mjs` as the Node argument in your MCP client. See [standalone runtime and client configuration](packages/runtime/README.md). The explicit registry exposes only the reviewed offline Stripe, Vercel, Sentry, PagerDuty, CloudWatch, RDS, Lambda, Supabase, EC2, Cloudflare, IAM, AWS Security and AWS Security Ext snapshots (108 tools). No live provider access or synthetic fixture is exposed.
