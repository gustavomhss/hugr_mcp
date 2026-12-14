# HuGR MCP

[Replay six investigations in your browser](https://humangr.com/tools/mcp) · [Desktop extension](distribution/README.md) · [Report your first run](https://github.com/gustavomhss/hugr_mcp/issues/new?template=first-run.yml)

**Checkout is slower. Did traffic shift to slower routes, or did requests slow down on the same routes?** HuGR gives your AI agent read-only tools to compare the two periods, inspect the evidence and tell you what remains unknown.

In the [synthetic shop incident](docs/showcase.md), at the original route mix, p95 moved from **at most 100 ms** to **over 100 ms and at most 900 ms**. The histogram cannot tell a 1 ms increase from a much larger one. A database connection queue overlaps the whole two-minute measurement. A monitor interruption overlaps 35 seconds. Check request traces before blaming either one.

[Download v1.4.0](https://github.com/gustavomhss/hugr_mcp/releases/tag/v1.4.0) · [Verify the package](docs/experimental-package-readme.md#obtain-and-verify-the-package) · [Guided setup](docs/setup.md) · [Upgrade to 1.4](docs/upgrade.md) · [MIT license](LICENSE)

HuGR runs locally as a Model Context Protocol (MCP) server. Choose from 108 diagnostics or investigate six questions across providers. You control the records and accounts each server can read.

## Smart Queries 1.5 source preview

[Try three decision analyses](docs/smart-queries/analyses.md) for webhook recovery, rollout exposure and invoice reconciliation. Run the synthetic cases locally or serve a reviewed snapshot over MCP.

[Try the 55-question catalog](docs/smart-queries/1.5.md), review cross-provider evidence, compare populations and rank alternative explanations. The guide also reports what happened when a real agent chose its own tools. The published package is described below.

## Smart Queries 1.4

[Which build stage slowed down?](docs/smart-queries/1.4.md) Inspect a regression on the same row, match projects and compare the evidence. Use the [visual composer](docs/smart-queries/studio-composer.md) to combine two to six diagnostics, preview the reads and run the query from your MCP client.

Choose from **47 questions** in Studio. The catalog combines eight recipes and 39 diagnostic plans, including [15 new multi-source investigations](docs/smart-queries/deep.md). Save a private profile, copy the MCP configuration and [compare recurring runs](docs/smart-queries/history.md).

## Try Smart Queries Studio

Did a deployment coincide with slower checkout requests? Open **Checkout signals**, keep **Deployment** and **Route p95** selected, then switch between GitHub and Vercel. The question stays the same. Try the synthetic examples with Node.js 22.12+.

```sh
npx --yes --ignore-scripts hugr-mcp@1.4.0 studio
```

Open the private terminal link on this machine. Explore eight Studio recipes and open **Exchange** for 39 agent queries or [configure read-only providers](docs/smart-queries/README.md#run-studio-with-local-providers) in **Live data**. Review the request limit before running a query. Credentials stay in the host environment. Share only the exported recipe. Stop with Ctrl+C.

## Start here

The stable command is `hugr-mcp`. Use the [client guide](docs/clients.md) for Codex, Claude Desktop and VS Code. To run the guided setup with a pinned npm version, use the following command from a terminal with Node.js 22.12+.

```sh
mkdir -p -m 700 "$HOME/.hugr-mcp"
npx --yes --ignore-scripts hugr-mcp@1.4.0 --init "$HOME/.hugr-mcp/first.json"
```

Choose `investigate`, then `demo`, then `all`. Copy the printed server settings into your client. The demo uses local synthetic data. For one question, try the refund example below.

Try a synthetic Stripe refund with **Node.js 22.12+**, `npx` and an MCP client that supports stdio. No credentials or checkout required. Add this server to your client's MCP configuration, then reconnect.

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

Run the setup wizard in a terminal. Choose an unused filename in a private directory. The command fetches the versioned package from GitHub Releases. You can also [verify and run the archive directly](docs/experimental-package-readme.md#obtain-and-verify-the-package).

```sh
mkdir -p -m 700 "$HOME/.hugr-mcp"
npx --yes --ignore-scripts --package=https://github.com/gustavomhss/hugr_mcp/releases/download/v1.4.0/hugr-mcp-1.4.0.tgz hugr-mcp --init "$HOME/.hugr-mcp/shop.json"
```

Choose `investigate`, then `demo`, then `all`. Add the printed server to your client and reconnect. This synthetic case uses local records and needs no provider credentials.

> Call `investigate_latency_spike` with `{"detail":"evidence"}`. Did the change in route mix explain the slowdown? Which events overlapped it, and for how long?

Check the numbers above against `findings.evidence` and `findings.overlaps`. The signal is observed with partial coverage. [Try the other five questions](docs/showcase.md) to see which release to inspect, which services showed impact, which payments failed to recover, how revenue changed and where costs rose.

## Connect your own data

Run the same wizard again, replacing `shop.json` with a fresh filename such as `selection.json`.

1. Choose `search` to find a question by keyword or pick a provider preset. Select only the resources your agent may inspect. Press Enter after your last selection.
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

For [cross-provider investigations](docs/investigations.md), review your case with `--investigation-plan` before starting `--investigate`. [Billing reads](docs/investigations.md#direct-billing-reads) require explicit selection. Statements are optional.

## Project status

- **[v1.4.0](docs/releases/v1.4.0.md)** adds visual composition, same-row checks, 15 multi-source investigations and collection on demand. Review the [public contract](docs/public-contract.md) and [release notes and limits](docs/releases/v1.4.0.md) before adopting it. [82 diagnostics have an API mode and 26 use local inputs only](packages/runtime/providers/contracts/README.md). Some API modes also need independent evidence such as an approved plan or export. Provider tests use simulated responses reviewed against official references. Live account compatibility remains unverified.
- **[v0.1.0](https://github.com/gustavomhss/hugr_mcp/releases/tag/v0.1.0)** remains available for the 108 qualified offline snapshots. You supply observations. The [1.4 and offline tools](docs/experimental-distribution.md) share inventory IDs but have different names and contracts. Keep offline integrations pinned to the v0.1.0 archive or its extracted launcher. Both versions use the same executable name. Avoid a global replacement.

HuGR MCP is free and self-hosted. You can use it without Orchestra, a HuGR account, a hosted gateway or mandatory telemetry. Diagnostics never execute remediation. Review the reported coverage and the [security policy](SECURITY.md) before using sensitive data.

## Explore and contribute

- [Build a Smart Query in Studio or JSON](docs/smart-queries/README.md) — an offline recipe library, synthetic replay, a [local provider form](docs/smart-queries/README.md#run-studio-with-local-providers) and [opt-in API collection for all eight templates](docs/smart-queries/live-sources.md).
- [Revenue Smart Queries](docs/smart-queries/01-revenue/IMPLEMENTATION.md) — four opt-in Stripe investigations with simulated provider tests.
- [Performance & Availability Smart Queries](docs/smart-queries/02-performance/IMPLEMENTATION.md) — four checkout-only candidates for bounded availability, robust latency review, sustained recovery and queue growth. Qualified with synthetic evidence and simulated AWS reads; not included in the published v1.4.0 package.
- [FinOps & Capacity Smart Queries](docs/smart-queries/05-efficiency/IMPLEMENTATION.md) — two checkout-only candidates for joint Lambda/Supabase capacity and RDS economic review, qualified with synthetic evidence and simulated providers; not included in the published v1.4.0 package.

- [When do investigation results help an agent?](benchmarks/decisions/README.md) In a paired study with Muse Ember, both paths scored 13/15 on small synthetic decisions. On five larger follow-ups, HuGR scored 5/5 and raw MCP scored 3/5 under the same response limit.

- [Which route would bring p95 back?](benchmarks/latency/README.md) The latency study uses 300 real Linux job timings and seven synthetic controls. The model answered all eight tasks correctly through either MCP. Token usage depended on the workload.

- [Historical-design expansion candidates](docs/expansion-candidates.md) — staged checkout-only tools, outside the stable and offline releases.

- [Run 108 simulated questions](packages/runtime/providers/README.md#try-an-operator-question), [try Stripe over stdio](packages/runtime/providers/stripe.md#current-refund-status) or [automate recurring questions](packages/runtime/providers/README.md#automate-recurring-questions).
- Review the [architecture](docs/architecture.md), [tool standard](docs/tool-standard.md), [qualification workflow](docs/qualification-workflow.md) and [roadmap](docs/roadmap.md).
- See [CONTRIBUTING.md](CONTRIBUTING.md) for development and [the canonical catalog](catalog/inventory.json) for implementation status.

### Historical qualification receipts

[Earlier reviews and CI records](docs/history-offline.md) preserve the offline qualification history and [provenance](docs/provenance.md). See the [foundation gates](docs/foundation-gates.md), [offline distribution](docs/distribution.md), [inventory reconciliation](docs/inventory-status.md), [protocol migration](docs/protocol-migration.md) and [unscored evidence](docs/unscored-evidence.md). The [seven paired offline tasks](benchmarks/utility48/RESULTS.md) showed equal accuracy and higher recorded costs with HuGR available. Those measurements do not establish an advantage for 1.0.

## Development — foundation only

Use Node.js 22.12+ and pnpm 10.32.1.

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm check
```

## Local installation (source checkout)

For 1.4, use the [provider launcher](packages/runtime/providers/README.md). The following steps prepare the offline runtime and print its catalog. See [offline tool selection](docs/tool-selection.md) to limit the catalog.

```sh
corepack enable
pnpm --filter @hugr/mcp-runtime... install --prod --frozen-lockfile
node packages/runtime/bin/hugr-mcp.mjs --catalog
```

Use an absolute path to `packages/runtime/bin/hugr-mcp.mjs` as the Node argument in your MCP client. See [standalone runtime and client configuration](packages/runtime/README.md). The explicit registry exposes only the reviewed offline Stripe, Vercel, Sentry, PagerDuty, CloudWatch, RDS, Lambda, Supabase, EC2, Cloudflare, IAM, AWS Security and AWS Security Ext snapshots (108 tools). No live provider access or synthetic fixture is exposed.

## Release Intelligence

Four opt-in release questions in the package cover canary identity/check evidence, comparable retry evidence recovery, bounded rollout exposure and release obligation reconciliation. See [REL qualification and commands](docs/smart-queries/03-releases/QUALIFICATION.md). Run `npx --yes --ignore-scripts hugr-mcp@1.4.0 --release-catalog` for the questions, sources and validation limits.

## Incident & Operations Intelligence — opt-in archive candidate

Five opt-in candidate questions are available in the 1.4 package through `--ops-catalog`, `--ops-schema`, `--ops-plan`, `--investigate-ops` and `--ops-demo`. See the [OPS integration guide](docs/smart-queries/04-incidents/INTEGRATION.md) for the exact contract, synthetic examples, independent data prerequisites and qualification boundaries. The 108-diagnostic registry stays unchanged. Live-account acceptance and comparative utility are not established.
