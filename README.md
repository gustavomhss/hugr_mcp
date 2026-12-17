# HuGR MCP
[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-gustavomhss-hugr-mcp-890ad378/badge.svg)](https://www.tensorblock.co/mcp/servers/github-gustavomhss-hugr-mcp-890ad378)


[Download the offline catalog](https://github.com/gustavomhss/hugr_mcp/releases/download/v2.0.1/hugr-replay.html) · [HumanGR](https://humangr.com/tools/mcp) · [Desktop extension](distribution/README.md) · [Report your first run](https://github.com/gustavomhss/hugr_mcp/issues/new?template=first-run.yml)

**Did checkout slow down, or did more shoppers take a slower route?** HuGR gives your AI agent read-only tools to compare the same mix of routes, check overlapping events and decide which traces to inspect first.

[Try HuGR MCP](#try-hugr-mcp) · [Three guided investigations](docs/first-investigation.md) · [Verify the package](docs/experimental-package-readme.md#obtain-and-verify-the-package) · [Migration guide](docs/upgrade.md) · [MIT license](LICENSE)

HuGR runs locally as a Model Context Protocol (MCP) server. Choose from 108 diagnostics or investigate six questions across providers. You control the records and accounts each server can read.

**Explore all 108 in [Glama](https://glama.ai/mcp/servers/gustavomhss/hugr_mcp)**. Ask your agent to find the Stripe refund diagnostic with `hugr_search`, check its inputs with `hugr_describe`, then try the example with `hugr_run`. The directory uses synthetic data. [Connect a local selection](docs/clients.md#dynamic-discovery) to run against your own records. Use version 2.0.1 or later.

## Try HuGR MCP

Use **Node.js 22.12+**, npm and an MCP client that supports stdio. In a macOS or Linux terminal, start the [stable 2.0.1 release](https://github.com/gustavomhss/hugr_mcp/releases/tag/v2.0.1) with a fresh filename.

```sh
mkdir -p -m 700 "$HOME/.hugr-mcp"
npx --yes --ignore-scripts hugr-mcp@2.0.1 --init "$HOME/.hugr-mcp/shop.json"
```

Type **`shop`**, add the printed server to your [MCP client](docs/clients.md) and reconnect. The six investigations use local synthetic records and need no provider credentials. Try this prompt.

> Call `investigate_latency_spike` with `{}`, then with `{"detail":"evidence"}`. Did checkout slow down at the original traffic mix? Which traces should I inspect first?

![Synthetic shop replay. At the same route mix, checkout p95 crossed 100 ms. Inspect fast-route traces for database waits.](docs/assets/shop-latency.gif)

The p95 rose from **at most 100 ms** to **over 100 ms and at most 900 ms**. The histogram leaves the exact increase unknown. Check traces on the `fast` route for database waits during the two-minute queue.

| Try another question in the same session | What to verify in the synthetic shop |
| --- | --- |
| [Did refunds explain the revenue drop?](docs/first-investigation.md#revenue) | Positive entries fell by $120. Check the earlier $300 entry. |
| [Did errors rise with the release?](docs/first-investigation.md#deployment) | Errors doubled on checkout. Verify the 100 missing version tags. |
| [How long did the latency signals overlap?](docs/first-investigation.md#latency) | The 35-second monitor interruption falls inside the 120-second queue. |

[Copy the client configuration](docs/first-investigation.md#set-up-once) or [explore all six questions](docs/showcase.md). For Smart Queries and Studio, keep [1.4.0](https://github.com/gustavomhss/hugr_mcp/releases/tag/v1.4.0) on a separate server entry and [review the breaking changes](docs/upgrade.md).

## Try one diagnostic

For a separate synthetic Stripe refund, add the server below to your client's MCP configuration and reconnect. If you already have a `hugr` entry for the shop, name this one `hugr-refund`. This demo needs no credentials or source checkout.

```json
{
  "mcpServers": {
    "hugr": {
      "command": "npx",
      "args": [
        "--yes",
        "--ignore-scripts",
        "--package=https://github.com/gustavomhss/hugr_mcp/releases/download/v2.0.1/hugr-mcp-2.0.1.tgz",
        "hugr-mcp",
        "--demo"
      ]
    }
  }
}
```

Try this prompt in your MCP client.

> Call `stripe_refund_reconciliation` with `{"chargeId":"demo_charge","asOf":1700000100}`. How much was refunded, how much is pending, and what failed?

Of the **$10.00 captured**, **$3.50** was refunded, **$2.00** is pending and a **$4.50** refund failed. You can check each item in `findings.answer.rows`. The demo uses local data and never contacts Stripe.

## Connect your own data

Run the [setup wizard](docs/setup.md) again, replacing `shop.json` with a fresh filename such as `selection.json`.

1. Choose `search` to find a question by keyword or pick a provider preset. Select only the resources your agent may inspect. Press Enter after your last selection.
2. Provide the listed read-only credentials through your MCP host's environment. Keep secrets out of the selection file and chat.
3. Replace the demo configuration with the client snippet printed by the wizard. Reconnect to collect the first snapshot.

For a long list, enter `@/absolute/path.json` at the item count prompt. The file should contain a JSON array. You can also paste a one-line array. The wizard copies the list into your private selection.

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

For [cross-provider investigations](docs/investigations.md), review your case with `--investigation-plan` before starting `--investigate`. [Billing reads](docs/investigations.md#direct-billing-reads) require explicit selection. Statements are optional.

## Project status

- All 108 diagnostics have a provider-backed option. Of the [26 additional collection options](docs/automatic-collection.md), nine can run directly and 17 require independent evidence. Some API modes also need independent evidence such as an approved plan or export. Provider tests use simulated responses reviewed against official references. Live account compatibility remains unverified.
- **[v0.1.0](https://github.com/gustavomhss/hugr_mcp/releases/tag/v0.1.0)** remains available for the 108 qualified offline snapshots. You supply observations. The [operational and offline tools](docs/experimental-distribution.md) share inventory IDs but have different names and contracts. Keep offline integrations pinned to the v0.1.0 archive or its extracted launcher. Both versions use the same executable name. Avoid a global replacement.

HuGR MCP is free and self-hosted. You can use it without Orchestra, a HuGR account, a hosted gateway or mandatory telemetry. Diagnostics never execute remediation. Review the reported coverage and the [security policy](SECURITY.md) before using sensitive data.

## Explore and contribute

- [Compare the Stripe integration with a local Stripe MCP](benchmarks/rc2/README.md) using synthetic API responses. The comparison measures work on fixed cases. It does not establish live provider compatibility.
- [Browse 108 diagnostics](docs/diagnostics.md) or [explore the six investigations](docs/showcase.md).

- [When do investigation results help an agent?](benchmarks/decisions/README.md) In a paired study with Muse Ember, both paths scored 13/15 on small synthetic decisions. On five larger follow-ups, HuGR scored 5/5 and raw MCP scored 3/5 under the same response limit.

- [Which route would bring p95 back?](benchmarks/latency/README.md) The latency study uses 300 real Linux job timings and seven synthetic controls. The model answered all eight tasks correctly through either MCP. Token usage depended on the workload.

- [Historical-design expansion candidates](docs/expansion-candidates.md) — staged checkout-only tools, outside the stable and offline releases.

- [Run 108 simulated questions](packages/runtime/providers/README.md#try-an-operator-question), [try Stripe over stdio](packages/runtime/providers/stripe.md#current-refund-status) or [automate recurring questions](packages/runtime/providers/README.md#automate-recurring-questions).
- Review the [architecture](docs/architecture.md), [tool standard](docs/tool-standard.md), [qualification workflow](docs/qualification-workflow.md) and [roadmap](docs/roadmap.md).
- See [CONTRIBUTING.md](CONTRIBUTING.md) for development and [the canonical catalog](catalog/inventory.json) for implementation status.

### Historical qualification receipts

[Earlier reviews and CI records](docs/history-offline.md) preserve the offline qualification history and [provenance](docs/provenance.md). See the [foundation gates](docs/foundation-gates.md), [offline distribution](docs/distribution.md), [inventory reconciliation](docs/inventory-status.md), [protocol migration](docs/protocol-migration.md) and [unscored evidence](docs/unscored-evidence.md). The [seven paired offline tasks](benchmarks/utility48/RESULTS.md) showed equal accuracy and higher recorded costs with HuGR available. Those measurements do not establish an advantage for 1.0.

## Development

Use Node.js 22.12+ and pnpm 10.32.1.

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm check
```

## Local installation (source checkout)

For operational diagnostics, use the [provider launcher](packages/runtime/providers/README.md). The following steps prepare the offline runtime and print its catalog. See [offline tool selection](docs/tool-selection.md) to limit the catalog.

```sh
corepack enable
pnpm --filter @hugr/mcp-runtime... install --prod --frozen-lockfile
node packages/runtime/bin/hugr-mcp.mjs --catalog
```

Use an absolute path to `packages/runtime/bin/hugr-mcp.mjs` as the Node argument in your MCP client. See [standalone runtime and client configuration](packages/runtime/README.md). The explicit registry exposes only the reviewed offline Stripe, Vercel, Sentry, PagerDuty, CloudWatch, RDS, Lambda, Supabase, EC2, Cloudflare, IAM, AWS Security and AWS Security Ext snapshots (108 tools). No live provider access or synthetic fixture is exposed.
