# Your first HuGR MCP investigation

Start with a synthetic checkout incident. You can check [revenue](#revenue), [a deployment](#deployment) and [latency](#latency) in the same session. The local server reads the [shop records](../packages/runtime/examples/investigation.json). You need no provider credentials, HuGR account or repository checkout.

## Set up once

Use Node.js 22.12 or later, npm and an MCP client that supports stdio. In a macOS or Linux terminal, run the following commands. The package download requires network access. For offline installation, use the [verified archive](clients.md#install-a-local-copy).

```sh
mkdir -p -m 700 "$HOME/.hugr-mcp"
npx --yes --ignore-scripts hugr-mcp@2.0.0 --init "$HOME/.hugr-mcp/shop.json"
```

1. Type **`shop`** at `Preset>` and press Enter. Setup saves a private file and prints a server entry. It refuses to overwrite files. If you already created this case, reuse it or choose a fresh filename.
2. When run with npx, the wizard prints a command that downloads the same version from GitHub Releases. Merge the printed `hugr` entry into your client's `mcpServers` and reconnect. Preserve other servers. If your client uses a different format, copy the printed command and arguments into the matching [Codex or VS Code configuration](clients.md#codex). The last two arguments should be `--investigate` and the absolute case path.
3. Check that your client lists six tools starting with `investigate_`. Pick one prompt below.

<details>
<summary>Use a short JSON configuration for the saved case</summary>

Replace the example path with the **absolute** path of the file you just created. This alternative downloads the pinned npm version as needed. Install only one entry for this case.

```json
{
  "mcpServers": {
    "hugr": {
      "command": "npx",
      "args": ["--yes", "--ignore-scripts", "hugr-mcp@2.0.0", "--investigate", "/absolute/path/to/shop.json"]
    }
  }
}
```

</details>

If a tool is missing, preview the saved selection locally.

```sh
npx --yes --ignore-scripts hugr-mcp@2.0.0 --investigation-plan "$HOME/.hugr-mcp/shop.json"
```

Expect `synthetic: true`, six questions and `providerAccess: "not_checked"`. The plan makes no provider requests. If you only see a refund tool, your client is running the separate `--demo` example. Check the command and reconnect.

## Revenue

> Call `investigate_revenue_drop` with `{}`, then with `{"detail":"evidence"}`. Did failed payments or refunds explain the drop? Which entry should I check first?

**Check the earlier $300 line.** The synthetic Stripe statement fell from $300 to $180 across adjacent ten-minute windows. Positive entries account for the $120 decline. The total of negative entries stayed flat. Removing the earlier $300 line in a sensitivity check turns the decline into a $180 gain. Verify the line before drawing conclusions.

In `findings`, check the Stripe statement's `metrics`, `review.positiveDeltaMinor` (−12000 cents) and `sensitivity.deltaWithoutLargestMinor` (18000 cents). The Stripe payment export shows one failed order at the cutoff. Neither that failure nor the Sentry and Vercel records link the order to the drop. Signed entries alone cannot identify refunds.

## Deployment

> Call `investigate_deployment_regression` with `{}`, then with `{"detail":"evidence"}`. Did checkout errors rise? Could missing release tags reverse the comparison? Is there enough evidence to blame the release?

**Inspect v2 and verify the revision mapping.** Sentry reports 10 errors per 1,000 checkout requests on v1 and 20 per 1,000 on v2 in the matched window. Another 100 requests, including five errors, have no version tag. Even the assignment most favorable to v2 leaves positive modeled excess errors.

Check the Sentry `routeWindows` and `attribution` fields in `findings.evidence`, then look for `findings.sensitivity.direction` equal to `always_positive`. CloudWatch counts rose from zero to three in equal two-minute windows. Vercel shows a failed R2 revision and another that recovered. Verify whether R2 corresponds to v2 before attributing the errors.

## Latency

> Call `investigate_latency_spike` with `{}`, then with `{"detail":"evidence"}`. Did checkout slow down at the original route mix? Which traces should I inspect first?

**Inspect traces for the route named `fast`.** At the original traffic mix, the Sentry p95 moved from at most 100 ms to over 100 ms and at most 900 ms. These are histogram bounds. Subtracting their ceilings cannot tell you the exact slowdown. In the model, replacing only the recent `fast` samples with earlier ones brings p95 back into its original bucket.

Check `histogramRanges` and `routeScenarios` on the Sentry row in `findings.evidence`. Supabase recorded a connection queue throughout the slower 120 seconds. A local Cloudflare monitor record shows an interruption during 35 of those seconds. Compare traces from those 35 seconds with the other 85 for database waits. See `findings.sensitivity.windows`. The case contains no CloudWatch latency series. The overlaps alone cannot identify the cause.

## Check the evidence

All three shop results report partial coverage. Read `findings.uncertainty` and `findings.nextCheck` in the summary and `findings.gaps` in the evidence. Both calls use one startup snapshot. If your client exposes the raw response, compare the summary's `findings.evidenceSha256` with the [digest of the original evidence text](investigations.md#choose-the-level-of-detail) **in the same session**. A local source digest can change after restart.

## Share what happened

[What did you decide to check next?](https://github.com/gustavomhss/hugr_mcp/issues/new?template=first-run.yml) If you got stuck, tell us the step where you stopped. If you came back for another incident, tell us what you still had to do by hand. A sentence or two is enough.

Reports are public. Use a synthetic example and leave out logs, screenshots, configuration files, account details and customer data. Follow the [security policy](../SECURITY.md) for private reports.

## Use your own records

Create a fresh case with `--init` and a new filename. Choose `investigate`, then `api` for guided collection, or [prepare a case](investigations.md#one-case-one-authorized-selection) from authorized exports. Keep the synthetic file separate.

| Wizard choice | What it reads | To reproduce the shop comparison |
| --- | --- | --- |
| `revenue` | [Stripe gross captures](investigations.md#direct-billing-reads) for one customer, currency and mode, grouped by charge creation time | Import comparable signed statement lines instead for the statement breakdown. Reconcile refunds and fees separately. |
| `deployment` | CloudWatch log errors around a change and Vercel production deployment attempts | Include matched Sentry route and release counters in a custom case for error rates. Verify revision identities independently. |
| `latency` | Sentry p95 by route and CloudWatch mean latency for one metric | Choose `latency+context` to add local Supabase pool or Cloudflare monitor observations. The shop omits the CloudWatch metric. |

The [API wizard](setup.md#build-a-case-with-your-own-resources) saves one question per file. Review the scope and missing sources with `--investigation-plan` before connecting. Automatic discovery normally needs a primary signal and two providers. A billing selector can enable its own question. Supply read-only credentials through the MCP host's private environment only for authorized sources. Collection runs at startup and provider charges may apply. Restart for a new snapshot. HuGR never executes remediation.

[All six shop questions](showcase.md) · [Setup options](setup.md) · [Investigation reference](investigations.md)
