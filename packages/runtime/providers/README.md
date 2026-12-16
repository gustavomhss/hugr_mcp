# Read provider data for a decision

This optional launcher collects records **when the MCP process starts**. The client lists and calls only the selected decisions. Each call works from that snapshot. Only parameters listed by the selected tool can change between calls. Restart to refresh by default. In the [operational beta](../../../docs/experimental-package-readme.md), the host can also set `refreshSeconds` with `bindScope: true` to recollect on demand after expiry. Use the [experimental archive](../../../docs/experimental-package-readme.md) to run it without a checkout or workspace dependencies; replace the source launcher path in this guide with the absolute packaged `bin/hugr-mcp.mjs` path. The 108-tool offline command and its standalone archive stay unchanged.

Use `--preflight /absolute/private/selection.json` to check local configuration before collection. To share the latest batch with an MCP process that has no provider credentials, [enable encrypted replay](history.md#query-a-scheduled-collection). The [history guide](history.md) also covers optional cross-session comparisons and importing refreshed evidence. Without these options, the selection remains stateless.

See the [mock review by catalog ID](contracts/README.md) for the official API references, changes to the simulated records, and boundaries of local evidence.

## Investigate across providers

The [investigation guide](../../../docs/investigations.md) covers six opt-in questions, automatic collection for selected sources and a credential-free case. Use the [development launcher](../../../README.md#try-the-development-build) to try the [new diagnostics](../../../docs/diagnostics.md).

## Try an operator question

With the [runtime dependencies installed](../../../README.md#local-installation-source-checkout), run these commands from the repository root. No credentials are needed.

```sh
node packages/runtime/test/provider-tasks.mjs --list
node packages/runtime/test/provider-tasks.mjs sentry_latency_mix
```

The Sentry example asks whether latency worsened after accounting for a change in traffic. Across the sampled requests, p95 fell from 100 ms to 50 ms. Holding the earlier route mix fixed gives **200 ms** for the later window. The result includes the slower route's alias. The example derives the histogram bounds from the samples and splits the time range at its midpoint.

Choose any exact tool name from the list. The [runner](../test/provider-tasks.mjs) prints one simulated case with these fields.

| Field | How to use it |
| --- | --- |
| `question`, `requires` | Check the question and what must be known or collected independently. |
| `selection` | Review the host configuration. Replace synthetic identifiers, times and evidence before using the scoped launcher. Check permissions and costs in the provider guide. |
| `arguments` | See the exact client request after the host binds fixed fields. An empty object still requires the host selection. |
| `readsPerCollection` | Count simulated data requests and AWS identity checks separately. |
| `findings` | Inspect the effective query, normalized source digest and answer, including gaps. |

Run `node packages/runtime/test/provider-tasks.mjs --all` for one JSON line per task. Each case exercises inline and host-bound collections with encrypted replay. The 60 examples with independent evidence also exercise scoped producer files and mapped exports. The official MCP client runs in memory with simulated HTTP and AWS CLI replies. The [refund example](stripe.md#current-refund-status) also runs through stdio.

Some questions need less evidence than a full investigation. For example, [RDS usage](aws-records.md) can show CPU and configuration flags without billing access. It cannot rank costs. [PagerDuty](pagerduty.md) can report impacted services now. Historical stability still needs dated observations. Use the full modes when the decision depends on those records.

## Fixed questions

All 70 fixed questions have a provider-backed option. The [26 added modes](../../../docs/automatic-collection.md) are opt-in. The table counts the included examples, including local fixtures that still work without credentials.

The [original 38 decisions](../../../evidence/operational-decisions/README.md) and the 70 fixed questions below cover the same 108 IDs as the offline inventory. The fixed questions use a separate experimental name per ID. Select the ID and options at startup, then call the tool with `{}`. The host supplies any policy, threshold or independent evidence up front. Restart to change that selection.

| Source in the example | Direct | Hybrid | Local |
| --- | ---: | ---: | ---: |
| [AWS metrics, EC2 and IAM](tasks/aws-metrics.md) | 2 | 6 | 0 |
| [AWS records](tasks/aws-records.md) | 1 | 4 | 3 |
| [Cloudflare](tasks/cloudflare.md) | 2 | 2 | 7 |
| [PagerDuty](tasks/pagerduty.md) | 1 | 4 | 3 |
| [Sentry](tasks/sentry.md) | 2 | 1 | 4 |
| [Stripe](tasks/stripe.md) | 2 | 4 | 4 |
| [Supabase](tasks/supabase.md) | 0 | 3 | 3 |
| [Vercel](tasks/vercel.md) | 0 | 6 | 6 |
| Total | 10 | 30 | 30 |

- **Direct** uses scoped provider records, with operator-selected identifiers, filters or thresholds. For example, `aws_cloudwatch_window_latency` weights each average by sample count and reports missing periods.
- **Hybrid** combines reads with independent records such as planned rollouts, previous observations or approvals. The example of `aws_cloudwatch_rollout_share` compares two count series against the supplied rollout schedule.
- **Local** uses independent evidence alone. For example, `supabase_compare_edge_builds` compares two CI manifests and identifies files with different digests even when build sizes agree. Local collection opens no provider transport.

Run any example by name. Inspect `selection` before adapting it to an authorized account. Use the [producer file format](history.md) for independently refreshed fields. The counts apply to the included examples. Some modes accept an export in place of a provider read. Preflight reports the selected kind for each fixed question. A local AWS export still needs the expected account and region to validate identity.

```sh
node packages/runtime/test/provider-tasks.mjs aws_cloudwatch_window_latency
node packages/runtime/test/provider-tasks.mjs aws_cloudwatch_rollout_share
node packages/runtime/test/provider-tasks.mjs supabase_compare_edge_builds
```

The client sees `findings.kind`, an empty `findings.query`, a source digest and the typed `findings.answer`. The digest covers the ID, validated host inputs and connection, collection time and answer. It excludes credentials, request headers and raw HTTP or CLI responses. Incomplete records can support a narrower answer. The guide for each provider identifies which conclusions require more evidence.

## Automate recurring questions

The examples above keep their original inputs for comparison. The eight linked guides also describe optional ways to supply less data on subsequent runs. For example, Stripe can collect balance movements between two observations, Cloudflare can retain the last route inventory and Supabase can hash the output of a CI build. A prior observation can establish change. An approved target still requires a policy or plan.

Use the [export guide](artifacts.md) to select fields directly from existing JSON or JSON Lines files, including ledger rows and CI reports. Use [encrypted history](history.md) to reuse earlier observations. Run `--provider-schemas` to see supported modes, options, importable fields and history support. The default `kind` describes the original example. Check `--preflight` for the selected mode before starting collection. Some provider-only modes answer a narrower question, such as whether readers moved since the last observation. Assessing compliance with approved store assignments still needs the approved roster.

## Beta session options

The [setup wizard and examples](../../../docs/experimental-package-readme.md) use the same selection format. In a selection for `--providers`, set `isolateProviders: true` to omit unavailable provider groups with a warning on stderr. Failed groups at startup require a restart to rejoin discovery. `--preflight` still checks every group.

With `bindScope: true`, an optional `refreshSeconds` integer from 30 to 86400 refreshes the selection when a tool needs a fresh snapshot. Each refresh can incur provider charges. A fixed time window remains fixed. No background timer polls providers. Both options are off by default and incompatible with persistent history. Use a separate selection for encrypted replay.

## Run a scoped session

Use Node 22.12+ with the repository's frozen workspace dependencies. Choose a provider below and prepare a private JSON file outside the checkout. Use a dedicated, read-only credential for the selected resources in the process environment. A sample for the Supabase recovery decision follows. Replace the synthetic project reference with an authorized project reference.

```json
{
  "version": 1,
  "sources": [
    {
      "id": "supabase/pitr_restore_readiness",
      "options": { "ref": "abcdefghijklmnopqrst", "project": "shop" }
    }
  ]
}
```

From the repository root, inspect the available configuration schemas without network access and launch the server with your file.

```sh
node packages/runtime/bin/local-decisions.mjs --provider-schemas
node packages/runtime/bin/local-decisions.mjs --providers /absolute/path/to/selection.json
```

In an MCP client, use `node` as the command, followed by the absolute launcher path, `--providers` and the absolute selection path as three arguments. For this example, supply `SUPABASE_ACCESS_TOKEN` through your host's secret manager. Call `supabase_recovery_point` with the project alias, incident time in Unix seconds and allowed distance in seconds, for example `{"project":"shop","incidentAt":1699999800,"toleranceSeconds":300}`. Choose an incident in the actual coverage interval. The response identifies the prior reported point and distance. A successful restore requires separate evidence.

## Let the host fill fixed arguments

Set `"bindScope": true` beside `version` in the selection file to have the host supply every query field that it fixes at collection. For the example above the client sends only `{"incidentAt":1699999800,"toleranceSeconds":300}`. For a decision with all arguments fixed, send `{}`. This does not enable additional provider lookups.

The tool description lists the fixed values. They are omitted from the client input schema, and an attempt to send one of them is rejected even if it matches. The host validates the reconstructed query and returns the full query in `findings.query`. Replay uses the same fields and values and requires the same selection. With the option omitted, continue supplying all fields marked `const` as before.

## Select sources

Choose one or more distinct inventory IDs. Each row in `sources` has `id`, `options` and an optional `connection` object. The examples linked from each guide contain matching host options, query and synthetic upstream replies. Copy only the scoped options, replace illustrative identifiers and times, and supply your own independent evidence where required. Never put tokens in JSON. Use non-sensitive aliases and a trusted, immutable configuration. The generated schemas describe structure. Additional consistency checks run during collection.

| Guide and examples | Environment variables | Connection |
| --- | --- | --- |
| [Stripe](stripe.md) | `STRIPE_SECRET_KEY` | Optional `{"connectedAccount":"acct_..."}` for delegated reads |
| [PagerDuty](pagerduty.md) | `PAGERDUTY_API_TOKEN` | Required `{"region":"us"}` or `{"region":"eu"}` |
| [Cloudflare](cloudflare.md) | `CLOUDFLARE_API_TOKEN` | Omit |
| [Supabase](supabase.md) | `SUPABASE_ACCESS_TOKEN` | Omit |
| [Sentry](sentry.md) | `SENTRY_AUTH_TOKEN` | Required region of `global`, `us` or `de` in `{"region":"global"}` |
| [Vercel](vercel.md) | `VERCEL_TOKEN` | Omit |
| [AWS metrics and logs](aws-metrics.md) and [AWS records](aws-records.md) | `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, and `AWS_SESSION_TOKEN` for temporary credentials | Required `{"accountId":"123456789012","region":"us-east-1"}` |

Use AWS CLI v2 from a trusted PATH for AWS sources. The host uses explicit environment credentials, checks STS account identity per source, and limits CLI calls to named read operations in commercial regions. Cost Explorer uses us-east-1 and requires explicit consent to request charges. Provider plans and API requests can incur fees. See [AWS CLI configuration](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-envvars.html) and [Sentry regions](https://docs.sentry.io/api/).

Each guide below lists opt-in selectors and their permissions. Examples include [one Lambda target](aws-metrics.md#check-a-single-lambda-proposal-without-maintaining-a-function-list), [one customer’s payment window](stripe.md#one-customers-payment-attempts) and [active subscribers to a price](stripe.md#all-active-subscribers-to-a-price). Each requires explicit host configuration. The MCP client cannot expand the selection.

## Coverage and boundaries

Some providers expose the observations directly. A deployment history can establish which revisions recovered. Comparing payments to approved amounts requires a separate approval record. Supabase cost review and Cloudflare device posture currently verify scope and identity via the provider and require external statements or evaluations. Instrumented Sentry Logs are prerequisites for the request and notification receipt analyses. Check each guide before relying on an answer.

- Every client connected to this process can query all selected sources. Use a separate session per authorized audience. Clients cannot supply URLs, headers, commands, files, raw responses or SQL. By default, fixed query values appear as `const` in the input schema. Both modes enforce scope during invocation.
- Data collection is sequential within a source and runs for up to three sources concurrently. The per-source description reports the start time. Reads across pages and sources are not atomic. Retention, sampling, delayed ingestion, attestations and competing writes can affect results. The source digest covers normalized observations, including any supplied host evidence.
- Configuration is limited to 38 sources per batch and a 1 MiB regular file. Each source permits 32 reads including AWS identity verification, 2 MiB per reply, 15 seconds per request, 60 seconds per source, 180 seconds overall. There are no automatic retries. Configure enough client startup time. Minimize the selection for shorter startup.
- By default, an invalid selection, unavailable required data or transport error stops startup without exposing partial tools, except where a provider guide explicitly permits a validated partial observation. The [current Stripe refund mode](stripe.md#current-refund-status) retains validated rows with explicit coverage and interruption; final totals remain unknown until coverage is complete. Check safe stderr codes such as `not_configured`, `access_denied`, `scope_mismatch`, `invalid_config`, `not_found`, `rate_limited`, `timeout`, `read_limit`, `response_too_large`, `invalid_response`, `upstream_failed` or `invalid_observation`. A valid diagnostic may explicitly report incomplete evidence.

## Reproduce the simulated checks

```sh
cd packages/runtime
node --import tsx --test providers/*.test.mjs providers/tasks/*.test.mjs
node test/provider-tasks.mjs --all
node --import tsx test/provider-decisions-smoke.mjs
node --import tsx test/history-smoke.mjs
```

The checks substitute synthetic HTTP responses and AWS command results. They exercise the existing analyzers, official MCP client, a separate stdio process and rejected calls. The authors supplied the simulated data. These checks do not qualify live accounts, endpoint compatibility, end-to-end operator effort or production registration.
