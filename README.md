# HuGR MCP

[Download the offline catalog](https://github.com/gustavomhss/hugr_mcp/releases/download/v2.0.0/hugr-replay.html) · [HumanGR](https://humangr.com/tools/mcp) · [Desktop extension](distribution/README.md) · [Report your first run](https://github.com/gustavomhss/hugr_mcp/issues/new?template=first-run.yml)

**Checkout is slower. Did traffic shift to slower routes, or did requests slow down on the same routes?** HuGR gives your AI agent read-only tools to compare the two periods, inspect the evidence and tell you what remains unknown.

In the [synthetic shop incident](docs/showcase.md), at the original route mix, p95 moved from **at most 100 ms** to **over 100 ms and at most 900 ms**. The histogram cannot tell a 1 ms increase from a much larger one. A database connection queue overlaps the whole two-minute measurement. A monitor interruption overlaps 35 seconds. Check request traces before blaming either one.

[Try HuGR MCP](#try-hugr-mcp) · [Verify the package](docs/experimental-package-readme.md#obtain-and-verify-the-package) · [Guided setup](docs/setup.md) · [Migration guide](docs/upgrade.md) · [MIT license](LICENSE)

HuGR runs locally as a Model Context Protocol (MCP) server. Choose from 108 diagnostics or investigate six questions across providers. You control the records and accounts each server can read.

## Try HuGR MCP

**[2.0.0](https://github.com/gustavomhss/hugr_mcp/releases/tag/v2.0.0)** is the stable release. Keep [1.4.0](https://github.com/gustavomhss/hugr_mcp/releases/tag/v1.4.0) for Smart Queries and Studio. [Review the breaking changes](docs/upgrade.md) before switching clients. Use a separate server entry and a fresh configuration for the RC.

The command is `hugr-mcp`. Use the [client guide](docs/clients.md) for Codex, Claude Desktop and VS Code. To run the guided setup with a pinned npm version, use the following command from a terminal with Node.js 22.12+.

```sh
mkdir -p -m 700 "$HOME/.hugr-mcp"
npx --yes --ignore-scripts hugr-mcp@2.0.0 --init "$HOME/.hugr-mcp/first.json"
```

Enter **shop**. Copy the printed settings into your client, reconnect and ask the following question. The six investigations use synthetic records and need no provider credentials.

> Call `investigate_latency_spike` with `{}`. Did checkout slow down even after accounting for traffic mix? Which traces should I inspect first?

Look for the decision, uncertainty and next check in `findings`. To verify the measurements, call the same tool with `{"detail":"evidence"}`. The [evidence digest](docs/public-contract.md#discovery-and-results) links the two replies in this session.

## Try one diagnostic

Try a synthetic Stripe refund with **Node.js 22.12+**, `npx` and an MCP client that supports stdio. No credentials or checkout required. Add this server to your client's MCP configuration, then reconnect.

```json
{
  "mcpServers": {
    "hugr": {
      "command": "npx",
      "args": [
        "--yes",
        "--ignore-scripts",
        "--package=https://github.com/gustavomhss/hugr_mcp/releases/download/v2.0.0/hugr-mcp-2.0.0.tgz",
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
npx --yes --ignore-scripts --package=https://github.com/gustavomhss/hugr_mcp/releases/download/v2.0.0/hugr-mcp-2.0.0.tgz hugr-mcp --init "$HOME/.hugr-mcp/shop.json"
```

Choose `investigate`, then `demo`, then `all`. Add the printed server to your client and reconnect. This synthetic case uses local records and needs no provider credentials.

> Call `investigate_latency_spike` with `{"detail":"evidence"}`. Did the change in route mix explain the slowdown? Which events overlapped it, and for how long?

Check the numbers above against `findings.evidence` and `findings.overlaps`. The signal is observed with partial coverage. [Try the other five questions](docs/showcase.md) to see which release to inspect, which services showed impact, which payments failed to recover, how revenue changed and where costs rose.

## Connect your own data

Run the same wizard again, replacing `shop.json` with a fresh filename such as `selection.json`.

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
